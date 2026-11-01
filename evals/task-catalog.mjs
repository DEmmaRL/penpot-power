// The T01–T13 task catalog and its closed verifier contracts.
//
// "Closed" means a task may only name a registered verifier id, version and
// assertion set. A task cannot carry executable verifier code, so migrating a v1
// catalog never runs legacy JavaScript; it checks hashes and rewrites metadata.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validateTask } from "./schema.mjs";

export const CATALOG_VERSION = 2;
export const TASK_IDS = Object.freeze(
  Array.from({ length: 13 }, (_, index) => `T${String(index + 1).padStart(2, "0")}`)
);

// T10 and T11 assert against written artifacts, so they take the semantic
// assertion. Every other task asserts canvas state.
const SEMANTIC_TASKS = new Set(["T10", "T11"]);

export const VERIFIER_CONTRACTS = Object.freeze(
  Object.fromEntries(
    TASK_IDS.map(id => {
      const slug = id.toLowerCase();
      return [
        id,
        {
          verifierId: `task.${slug}`,
          verifierVersion: 2,
          assertions: [`${slug}.${SEMANTIC_TASKS.has(id) ? "semantic" : "state"}`]
        }
      ];
    })
  )
);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const FORBIDDEN_LEGACY_KEYS = ["verify", "verifyCode", "code", "command", "path"];

export function hashVerifierContract(contract) {
  const payload = {
    verifierId: contract.verifierId,
    verifierVersion: contract.verifierVersion,
    assertions: contract.assertions
  };
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

/** Key-order-independent hash, so a reordered v1 catalog still matches. */
export function hashLegacyTask(task) {
  const sort = value => {
    if (Array.isArray(value)) return value.map(sort);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map(key => [key, sort(value[key])])
      );
    }
    return value;
  };
  return createHash("sha256").update(JSON.stringify(sort(task))).digest("hex");
}

export function readTaskCatalog(path = join(ROOT, "evals/tasks.json")) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function contractMatches(task, contract) {
  return (
    task.verifierId === contract.verifierId &&
    task.verifierVersion === contract.verifierVersion &&
    JSON.stringify(task.assertions) === JSON.stringify(contract.assertions)
  );
}

export function validateTaskCatalog(catalog) {
  const errors = [];
  const versionsOk =
    catalog &&
    catalog.version === CATALOG_VERSION &&
    catalog.schemaVersion === 2 &&
    catalog.tasksVersion === 2;
  if (!versionsOk) errors.push("catalog: schema/version must be 2");
  if (!Array.isArray(catalog?.tasks)) errors.push("$.tasks: must be an array");

  const seen = new Set();
  for (const task of catalog?.tasks || []) {
    const result = validateTask(task);
    errors.push(...result.errors.map(error => `${task.id || "?"}${error.path}: ${error.message}`));

    if (seen.has(task.id)) errors.push(`${task.id}: duplicate task id`);
    seen.add(task.id);

    const complete =
      task.fixture && task.preconditions && task.effects && task.snapshotContract && task.bias;
    if (!complete) errors.push(`${task.id}: metadata is incomplete`);

    if (FORBIDDEN_LEGACY_KEYS.some(key => task[key])) {
      errors.push(`${task.id}: executable legacy verifier data is forbidden`);
    }

    const contract = VERIFIER_CONTRACTS[task.id];
    if (contract && !contractMatches(task, contract)) {
      errors.push(`${task.id}: verifier contract is not registered`);
    }
  }

  for (const id of TASK_IDS) {
    if (!seen.has(id)) errors.push(`${id}: missing`);
  }
  return { valid: errors.length === 0, errors };
}

export function getTask(taskId, catalog = readTaskCatalog()) {
  const task = catalog.tasks.find(item => item.id.toUpperCase() === String(taskId).toUpperCase());
  if (task) return task;
  const valid = catalog.tasks.map(item => item.id).join(", ");
  throw new Error(`Unknown task ID "${taskId}". Valid IDs: ${valid}`);
}

export function migrateLegacyTasks(legacy, legacyMap) {
  if (legacy?.version !== 1 || !Array.isArray(legacy.tasks)) {
    throw new Error("Only tasks catalog version 1 can be migrated");
  }

  const tasks = legacy.tasks.map(task => {
    const mapping = legacyMap?.tasks?.[task.id];
    if (!mapping || mapping.v1Hash !== hashLegacyTask(task)) {
      throw new Error(`${task.id}: legacy verifier hash mismatch or mapping missing`);
    }

    const contract = VERIFIER_CONTRACTS[task.id];
    const targetOk =
      mapping.target &&
      contractMatches(mapping.target, contract) &&
      mapping.v2Hash === hashVerifierContract(mapping.target);
    if (!targetOk) {
      throw new Error(`${task.id}: v2 verifier destination/version/hash/assertions mismatch`);
    }

    const type = task.verify?.type === "shell" ? "shell" : "penpot";
    const isExternalFixture = task.id === "T09";

    return {
      id: task.id,
      version: 2,
      category: task.category,
      prompt: task.prompt,
      verifierId: mapping.target.verifierId,
      verifierVersion: mapping.target.verifierVersion,
      legacyVerifierHash: mapping.v1Hash,
      fixture: isExternalFixture ? "remote-png-manifest" : "fixture-v2",
      preconditions: isExternalFixture
        ? ["approved external fixture manifest"]
        : ["focused page and local fixture manifest"],
      effects: {
        allowed: task.control ? ["task-specific control mutation"] : ["task-specific mutation"],
        forbidden: ["unrelated pages", "unlisted shapes", "credentials", "network fetches from CI"]
      },
      selector: { scope: type === "shell" ? "artifact" : "currentPage", task: task.id },
      assertions: [...mapping.target.assertions],
      snapshotContract: {
        before: true,
        after: true,
        required: type === "penpot",
        completeness: "complete-or-not_collected"
      },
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

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = validateTaskCatalog(readTaskCatalog());
  if (!result.valid) {
    console.error(result.errors.join("\n"));
    process.exit(1);
  }
  console.log(`Task catalog v2 valid: ${TASK_IDS.length} tasks`);
}
