import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateTask } from "./schema.mjs";

export const CATALOG_VERSION = 2;
export const TASK_IDS = Object.freeze(Array.from({ length: 13 }, (_, i) => `T${String(i + 1).padStart(2, "0")}`));
export const VERIFIER_CONTRACTS = Object.freeze(Object.fromEntries(TASK_IDS.map(id => [id, { verifierId: `task.${id.toLowerCase()}`, verifierVersion: 2, assertions: [`${id.toLowerCase()}.${id === "T10" || id === "T11" ? "semantic" : "state"}`] }])));
const ROOT = join(new URL(".", import.meta.url).pathname, "..");

export function hashVerifierContract(contract) { return createHash("sha256").update(JSON.stringify({ verifierId: contract.verifierId, verifierVersion: contract.verifierVersion, assertions: contract.assertions })).digest("hex"); }

export function hashLegacyTask(task) { const sort = value => Array.isArray(value) ? value.map(sort) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])])) : value; return createHash("sha256").update(JSON.stringify(sort(task))).digest("hex"); }
export function readTaskCatalog(path = join(ROOT, "evals/tasks.json")) { return JSON.parse(readFileSync(path, "utf8")); }

export function validateTaskCatalog(catalog) {
  const errors = [];
  if (!catalog || catalog.version !== CATALOG_VERSION || catalog.schemaVersion !== 2 || catalog.tasksVersion !== 2) errors.push("catalog: schema/version must be 2");
  if (!Array.isArray(catalog?.tasks)) errors.push("$.tasks: must be an array");
  const seen = new Set();
  for (const task of catalog?.tasks || []) {
    const result = validateTask(task);
    errors.push(...result.errors.map(error => `${task.id || "?"}${error.path}: ${error.message}`));
    if (seen.has(task.id)) errors.push(`${task.id}: duplicate task id`);
    seen.add(task.id);
    if (!task.fixture || !task.preconditions || !task.effects || !task.snapshotContract || !task.bias) errors.push(`${task.id}: metadata is incomplete`);
    if (task.verify || task.verifyCode || task.code || task.command || task.path) errors.push(`${task.id}: executable legacy verifier data is forbidden`);
    const contract = VERIFIER_CONTRACTS[task.id];
    if (contract && (task.verifierId !== contract.verifierId || task.verifierVersion !== contract.verifierVersion || JSON.stringify(task.assertions) !== JSON.stringify(contract.assertions))) errors.push(`${task.id}: verifier contract is not registered`);
  }
  for (const id of TASK_IDS) if (!seen.has(id)) errors.push(`${id}: missing`);
  return { valid: errors.length === 0, errors };
}

export function getTask(taskId, catalog = readTaskCatalog()) {
  const task = catalog.tasks.find(item => item.id.toUpperCase() === String(taskId).toUpperCase());
  if (!task) throw new Error(`Unknown task ID "${taskId}". Valid IDs: ${catalog.tasks.map(item => item.id).join(", ")}`);
  return task;
}

export function migrateLegacyTasks(legacy, legacyMap) {
  if (legacy?.version !== 1 || !Array.isArray(legacy.tasks)) throw new Error("Only tasks catalog version 1 can be migrated");
  const tasks = legacy.tasks.map(task => {
    const mapping = legacyMap?.tasks?.[task.id];
    if (!mapping || mapping.v1Hash !== hashLegacyTask(task)) throw new Error(`${task.id}: legacy verifier hash mismatch or mapping missing`);
    const contract = VERIFIER_CONTRACTS[task.id];
    if (!mapping.target || mapping.target.verifierId !== contract.verifierId || mapping.target.verifierVersion !== contract.verifierVersion || JSON.stringify(mapping.target.assertions) !== JSON.stringify(contract.assertions) || mapping.v2Hash !== hashVerifierContract(mapping.target)) throw new Error(`${task.id}: v2 verifier destination/version/hash/assertions mismatch`);
    const type = task.verify?.type === "shell" ? "shell" : "penpot";
    return {
      id: task.id, version: 2, category: task.category, prompt: task.prompt,
      verifierId: mapping.target.verifierId, verifierVersion: mapping.target.verifierVersion,
      legacyVerifierHash: mapping.v1Hash, fixture: task.id === "T09" ? "remote-png-manifest" : "fixture-v2",
      preconditions: task.id === "T09" ? ["approved external fixture manifest"] : ["focused page and local fixture manifest"],
      effects: { allowed: task.control ? ["task-specific control mutation"] : ["task-specific mutation"], forbidden: ["unrelated pages", "unlisted shapes", "credentials", "network fetches from CI"] },
      selector: { scope: type === "shell" ? "artifact" : "currentPage", task: task.id },
      assertions: [...mapping.target.assertions],
      snapshotContract: { before: true, after: true, required: type === "penpot", completeness: "complete-or-not_collected" },
      bias: { source: "author-designed task", control: Boolean(task.control), liveStatus: "live-pending" },
      control: Boolean(task.control)
    };
  });
  return { schemaVersion: 2, tasksVersion: 2, version: 2, fixtures: legacy.fixtures || {}, tasks };
}

export function loadAndValidateCatalog(path) {
  const catalog = readTaskCatalog(path);
  const result = validateTaskCatalog(catalog);
  if (!result.valid) throw new Error(`Task catalog invalid: ${result.errors.join("; ")}`);
  return catalog;
}

if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) {
  const result = validateTaskCatalog(readTaskCatalog());
  if (!result.valid) { console.error(result.errors.join("\n")); process.exit(1); }
  console.log(`Task catalog v2 valid: ${TASK_IDS.length} tasks`);
}
