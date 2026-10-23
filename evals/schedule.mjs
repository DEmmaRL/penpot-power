import { existsSync, readFileSync } from "node:fs";
import { canonicalHash } from "./canonical-json.mjs";
import { ARMS } from "./schema.mjs";
import { ARM_PROVENANCE, createProvenance, poolingGroupForArm } from "./arms.mjs";
import { loadAndValidateCatalog } from "./task-catalog.mjs";

export function rng(seed) { let a = Number(seed) | 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffle(values, random) { const result = [...values]; for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; } return result; }
export function generateSchedule({ seed = 20261020, reps = 5, tasks, arms = ["direct-mcp", "mcp-power", "ai-kit", "ai-kit-power", "local-mcp"], manifestId = "manifest-v2" } = {}) {
  const selectedTasks = [...new Set(tasks || loadAndValidateCatalog().tasks.map(task => task.id))].sort();
  const selectedArms = [...new Set(arms)].sort();
  if (!Number.isInteger(Number(seed)) || !Number.isInteger(Number(reps)) || Number(reps) < 1) throw new Error("seed and reps must be positive integers");
  for (const arm of selectedArms) if (!ARMS.has(arm)) throw new Error(`Unknown arm "${arm}"`);
  const catalog = loadAndValidateCatalog();
  for (const task of selectedTasks) if (!catalog.tasks.some(item => item.id === task)) throw new Error(`Unknown task "${task}"`);
  const random = rng(seed); const rows = []; let order = 0;
  for (let rep = 1; rep <= Number(reps); rep++) for (const taskId of shuffle(selectedTasks, random)) for (const arm of shuffle(selectedArms, random)) rows.push({ order: ++order, rep, taskId, arm, pairId: `${manifestId}:rep-${rep}:${taskId}`, poolingGroup: poolingGroupForArm(arm), provenance: createProvenance(arm), seed: Number(seed) });
  const scheduleHash = canonicalHash(rows);
  return { schemaVersion: 2, scheduleVersion: 2, manifestId, seed: Number(seed), repetitions: Number(reps), tasks: selectedTasks, arms: selectedArms, scheduleHash, rows };
}
function arg(name, fallback) { const item = process.argv.slice(2).find(value => value.startsWith(`--${name}=`)); return item ? item.slice(name.length + 3) : fallback; }
function legacy() { const seed = Number(process.argv[2] ?? 20261020); const reps = Number(process.argv[3] ?? 5); const { tasks } = JSON.parse(readFileSync(new URL("./tasks.json", import.meta.url), "utf8")); const random = rng(seed); const rows = [["order", "rep", "task", "arm"]]; let order = 0; for (let rep = 1; rep <= reps; rep++) for (const task of shuffle(tasks.map(item => item.id), random)) for (const arm of rep % 2 === 1 ? ["A", "B"] : ["B", "A"]) rows.push([++order, rep, task, arm]); process.stdout.write(`${rows.map(row => row.join(",")).join("\n")}\n`); console.error("warning: legacy A/B schedule; use --seed/--reps/--tasks/--arms/--format=jsonl"); }
if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) { if (!process.argv.slice(2).some(value => value.startsWith("--"))) legacy(); else { try {  const manifestPath = arg("manifest", null);
  const supplied = manifestPath && existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
  const schedule = generateSchedule({ seed: arg("seed", supplied?.seed ?? 20261020), reps: arg("reps", supplied?.repetitions ?? 5), tasks: arg("tasks", undefined)?.split(",").filter(Boolean) || supplied?.tasks, arms: arg("arms", undefined)?.split(",").filter(Boolean) || supplied?.arms?.map(arm => typeof arm === "string" ? arm : arm.id), manifestId: supplied?.manifestId || manifestPath || "manifest-v2" }); const format = arg("format", "jsonl"); if (format === "jsonl") process.stdout.write(schedule.rows.map(row => JSON.stringify({ ...row, scheduleHash: schedule.scheduleHash })).join("\n") + "\n"); else if (format === "json") process.stdout.write(`${JSON.stringify(schedule, null, 2)}\n`); else if (format === "csv") process.stdout.write(["order,rep,taskId,arm,pairId,poolingGroup,scheduleHash", ...schedule.rows.map(row => [row.order, row.rep, row.taskId, row.arm, row.pairId, row.poolingGroup, schedule.scheduleHash].join(","))].join("\n") + "\n"); else throw new Error("format must be jsonl, json, or csv"); } catch (error) { console.error(error.message); process.exit(2); } } }
