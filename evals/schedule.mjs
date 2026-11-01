// Seeded, reproducible run order.
//
// The same seed, catalog, arms and repetition count always produce identical
// bytes, so a schedule can be published before a run and checked afterwards
// against scheduleHash.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { canonicalHash } from "./canonical-json.mjs";
import { ARMS } from "./schema.mjs";
import { createProvenance, poolingGroupForArm } from "./arms.mjs";
import { loadAndValidateCatalog } from "./task-catalog.mjs";

export const DEFAULT_SEED = 20261020;
export const DEFAULT_REPS = 3;
export const DEFAULT_ARMS = ["direct-mcp", "mcp-power"];

export function rng(seed) {
  let a = Number(seed) | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(values, random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function generateSchedule({
  seed = DEFAULT_SEED,
  reps = DEFAULT_REPS,
  tasks,
  arms = DEFAULT_ARMS,
  manifestId = "manifest-v2"
} = {}) {
  const catalog = loadAndValidateCatalog();
  const selectedTasks = [...new Set(tasks || catalog.tasks.map(task => task.id))].sort();
  const selectedArms = [...new Set(arms)].sort();

  if (!Number.isInteger(Number(seed)) || !Number.isInteger(Number(reps)) || Number(reps) < 1) {
    throw new Error("seed and reps must be positive integers");
  }
  for (const arm of selectedArms) {
    if (!ARMS.has(arm)) throw new Error(`Unknown arm "${arm}"`);
  }
  for (const task of selectedTasks) {
    if (!catalog.tasks.some(item => item.id === task)) throw new Error(`Unknown task "${task}"`);
  }

  const random = rng(seed);
  const rows = [];
  let order = 0;
  for (let rep = 1; rep <= Number(reps); rep++) {
    for (const taskId of shuffle(selectedTasks, random)) {
      for (const arm of shuffle(selectedArms, random)) {
        rows.push({
          order: ++order,
          rep,
          taskId,
          arm,
          pairId: `${manifestId}:rep-${rep}:${taskId}`,
          poolingGroup: poolingGroupForArm(arm),
          provenance: createProvenance(arm),
          seed: Number(seed)
        });
      }
    }
  }

  return {
    schemaVersion: 2,
    scheduleVersion: 2,
    manifestId,
    seed: Number(seed),
    repetitions: Number(reps),
    tasks: selectedTasks,
    arms: selectedArms,
    scheduleHash: canonicalHash(rows),
    rows
  };
}

const CSV_HEADER = "order,rep,taskId,arm,pairId,poolingGroup,scheduleHash";

function formatSchedule(schedule, format) {
  if (format === "jsonl") {
    return `${schedule.rows
      .map(row => JSON.stringify({ ...row, scheduleHash: schedule.scheduleHash }))
      .join("\n")}\n`;
  }
  if (format === "json") return `${JSON.stringify(schedule, null, 2)}\n`;
  if (format === "csv") {
    const rows = schedule.rows.map(row =>
      [row.order, row.rep, row.taskId, row.arm, row.pairId, row.poolingGroup, schedule.scheduleHash].join(",")
    );
    return `${[CSV_HEADER, ...rows].join("\n")}\n`;
  }
  throw new Error("format must be jsonl, json, or csv");
}

function arg(name, fallback) {
  const item = process.argv.slice(2).find(value => value.startsWith(`--${name}=`));
  return item ? item.slice(name.length + 3) : fallback;
}

function cli() {
  const manifestPath = arg("manifest", null);
  const supplied = manifestPath && existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
  const schedule = generateSchedule({
    seed: arg("seed", supplied?.seed ?? DEFAULT_SEED),
    reps: arg("reps", supplied?.repetitions ?? DEFAULT_REPS),
    tasks: arg("tasks", undefined)?.split(",").filter(Boolean) || supplied?.tasks,
    arms:
      arg("arms", undefined)?.split(",").filter(Boolean) ||
      supplied?.arms?.map(arm => (typeof arm === "string" ? arm : arm.id)),
    manifestId: supplied?.manifestId || manifestPath || "manifest-v2"
  });
  process.stdout.write(formatSchedule(schedule, arg("format", "jsonl")));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    cli();
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
