// Contract validation for manifests, result rows, snapshots and tasks.
//
// Every validator returns { valid, errors } rather than throwing, so a caller
// can report all problems at once. Unknown keys are errors on purpose: a typo in
// a result row would otherwise be silently dropped from the statistics.
import { safeDiagnostic, assertNoSecrets } from "./redaction.mjs";

export const SUPPORTED_SCHEMA_VERSION = 2;
export const VERSION_CONTRACT = Object.freeze({ schemaVersion: 2, tasksVersion: 2, harnessVersion: 2 });
export const LIMITS = Object.freeze({ id: 128, name: 256, prompt: 4096, diagnostic: 500, rows: 100000 });
export const STATUSES = new Set(["pass", "fail", "unavailable", "skipped", "excluded", "invalid"]);

// Two arms only: the comparison differs solely in whether the power is
// installed. See evals/arms.mjs for why extra arms are deferred.
export const ARMS = new Set(["direct-mcp", "mcp-power"]);

const MANIFEST_KEYS = new Set([
  "schemaVersion",
  "tasksVersion",
  "rowContract",
  "harnessVersion",
  "manifestId",
  "arms",
  "tasks",
  "fixtures",
  "provenance",
  "pluginApiContract",
  "seed",
  "repetitions",
  "poolingGroup"
]);

const ROW_KEYS = new Set([
  "schemaVersion",
  "rowContractVersion",
  "attemptId",
  "runId",
  "pairId",
  "scheduleId",
  "taskId",
  "arm",
  "category",
  "rep",
  "prompt",
  "promptHash",
  "protocol",
  "pass",
  "status",
  "error",
  "errors",
  "callErrors",
  "reason",
  "retryOf",
  "intervention",
  "evidence",
  "fixtureManifestHash",
  "snapshot",
  "provenance",
  "poolingGroup",
  "diagnostics",
  "seconds",
  "executeCodeCalls",
  "calls"
]);

const SNAPSHOT_KEYS = new Set([
  "schemaVersion",
  "snapshotId",
  "complete",
  "pageId",
  "fingerprint",
  "shapes",
  "capturedAt",
  "diagnostics"
]);

const TASK_KEYS = new Set([
  "id",
  "version",
  "category",
  "prompt",
  "verifierId",
  "verifierVersion",
  "legacyVerifierHash",
  "fixture",
  "preconditions",
  "selector",
  "effects",
  "assertions",
  "snapshotContract",
  "bias",
  "control"
]);

const NON_TERMINAL_STATUSES = ["unavailable", "skipped", "excluded", "invalid"];

function issue(path, message, code = "invalid") {
  return { path, code, message };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function object(value, path) {
  return isPlainObject(value) ? [] : [issue(path, "must be an object")];
}

function knownKeys(value, keys, path) {
  return Object.keys(value || {})
    .filter(key => !keys.has(key))
    .map(key => issue(`${path}.${key}`, "unknown key"));
}

function stringField(value, key, path, required = false, max = LIMITS.name) {
  if (value?.[key] == null) return required ? [issue(`${path}.${key}`, "is required")] : [];
  const field = value[key];
  if (typeof field === "string" && field.length > 0 && field.length <= max) return [];
  return [issue(`${path}.${key}`, `must be a non-empty string of at most ${max} characters`)];
}

export function validateManifest(manifest) {
  const errors = [...object(manifest, "$"), ...knownKeys(manifest, MANIFEST_KEYS, "$")];
  if (!isPlainObject(manifest)) return { valid: false, errors };

  if (manifest.schemaVersion !== 2) errors.push(issue("$.schemaVersion", "must be 2", "unsupported-version"));
  if (manifest.tasksVersion !== 2) errors.push(issue("$.tasksVersion", "must be 2", "unsupported-version"));
  if (manifest.rowContract?.version !== 2 || manifest.rowContract?.format !== "jsonl") {
    errors.push(issue("$.rowContract", "must be JSONL v2", "unsupported-version"));
  }
  if (manifest.harnessVersion !== 2) errors.push(issue("$.harnessVersion", "must be 2", "unsupported-version"));
  errors.push(...stringField(manifest, "manifestId", "$", true, LIMITS.id));

  if (!Array.isArray(manifest.arms) || !manifest.arms.length) {
    errors.push(issue("$.arms", "must contain at least one arm"));
  } else {
    manifest.arms.forEach((arm, index) => {
      if (!ARMS.has(arm.id)) errors.push(issue(`$.arms[${index}].id`, "unknown arm"));
      if (!arm.provenance) errors.push(issue(`$.arms[${index}].provenance`, "is required"));
    });
  }

  const contract = manifest.pluginApiContract;
  if (!isPlainObject(contract)) {
    errors.push(issue("$.pluginApiContract", "must be a structured contract", "unsupported-contract"));
  } else {
    if (!Array.isArray(contract.operations) || typeof contract.status !== "string") {
      errors.push(issue("$.pluginApiContract", "must include status and operations", "unsupported-contract"));
    }
    if (contract.operationForms != null && !isPlainObject(contract.operationForms)) {
      errors.push(issue("$.pluginApiContract.operationForms", "must be an object", "unsupported-contract"));
    }
  }

  for (const path of assertNoSecrets(manifest)) errors.push(issue(path, "secret is not allowed", "secret"));
  return { valid: !errors.length, errors };
}

export function validateResultRow(row) {
  const errors = [...object(row, "$"), ...knownKeys(row, ROW_KEYS, "$")];
  if (!isPlainObject(row)) return { valid: false, errors };

  if (row.schemaVersion !== 2) errors.push(issue("$.schemaVersion", "must be 2", "unsupported-version"));
  if (row.rowContractVersion !== 2) {
    errors.push(issue("$.rowContractVersion", "must be 2", "unsupported-version"));
  }
  errors.push(
    ...stringField(row, "attemptId", "$", true, LIMITS.id),
    ...stringField(row, "taskId", "$", true, LIMITS.id),
    ...stringField(row, "prompt", "$", false, LIMITS.prompt),
    ...stringField(row, "promptHash", "$", false, LIMITS.id),
    ...stringField(row, "protocol", "$", false, LIMITS.name)
  );

  if (!ARMS.has(row.arm)) errors.push(issue("$.arm", "unknown arm"));
  if (!STATUSES.has(row.status)) errors.push(issue("$.status", "unknown status"));

  // A terminal row asserts an outcome, so it needs a boolean and evidence either
  // way. A non-terminal row must not claim a pass.
  const terminal = row.status === "pass" || row.status === "fail";
  if (terminal && typeof row.pass !== "boolean") {
    errors.push(issue("$.pass", "terminal states require boolean pass"));
  }
  if (!terminal && row.pass !== null && typeof row.pass !== "boolean") {
    errors.push(issue("$.pass", "non-terminal states require null or boolean pass"));
  }
  if (row.status === "pass" && (!row.pass || !row.evidence)) {
    errors.push(issue("$.evidence", "pass requires evidence"));
  }
  if (row.status === "fail" && (row.pass || !row.evidence)) {
    errors.push(issue("$.evidence", "fail requires negative evidence"));
  }
  if (NON_TERMINAL_STATUSES.includes(row.status) && row.pass === true) {
    errors.push(issue("$.pass", `${row.status} cannot pass`));
  }
  if (row.status === "excluded" && (!row.retryOf || !row.reason)) {
    errors.push(issue("$", "excluded requires retryOf and reason"));
  }

  if (row.provenance != null && !isPlainObject(row.provenance)) {
    errors.push(issue("$.provenance", "must be an object"));
  }
  if (row.poolingGroup != null && (typeof row.poolingGroup !== "string" || !row.poolingGroup)) {
    errors.push(issue("$.poolingGroup", "must be a non-empty string"));
  }
  const badDiagnostics =
    row.diagnostics != null &&
    (!Array.isArray(row.diagnostics) || row.diagnostics.some(item => typeof item !== "string"));
  if (badDiagnostics) errors.push(issue("$.diagnostics", "must be a list of strings"));

  // The prompt is task text, not a secret, and would otherwise trip the scanner.
  const { prompt: _prompt, promptHash: _promptHash, ...rowWithoutPrompt } = row;
  for (const path of assertNoSecrets(rowWithoutPrompt)) {
    errors.push(issue(path, "secret is not allowed", "secret"));
  }
  return { valid: !errors.length, errors };
}

export function validateSnapshot(snapshot) {
  const errors = [...object(snapshot, "$"), ...knownKeys(snapshot, SNAPSHOT_KEYS, "$")];
  if (errors.length) return { valid: false, errors };

  if (snapshot.schemaVersion !== 2) errors.push(issue("$.schemaVersion", "must be 2", "unsupported-version"));
  errors.push(...stringField(snapshot, "snapshotId", "$", true, LIMITS.id));
  if (typeof snapshot.complete !== "boolean") errors.push(issue("$.complete", "must be boolean"));
  if (snapshot.complete && !snapshot.fingerprint) {
    errors.push(issue("$.fingerprint", "complete snapshot requires fingerprint"));
  }
  return { valid: !errors.length, errors };
}

export function validateTask(task) {
  const errors = [...object(task, "$"), ...knownKeys(task, TASK_KEYS, "$")];
  if (errors.length) return { valid: false, errors };

  errors.push(
    ...stringField(task, "id", "$", true, LIMITS.id),
    ...stringField(task, "verifierId", "$", true, LIMITS.id),
    ...stringField(task, "legacyVerifierHash", "$", true, 128)
  );
  if (task.version !== 2 || task.verifierVersion !== 2) {
    errors.push(issue("$.version", "task and verifier versions must be 2", "unsupported-version"));
  }
  if (typeof task.prompt !== "string" || !task.prompt) errors.push(issue("$.prompt", "is required"));

  const complete =
    task.fixture &&
    task.preconditions &&
    task.effects &&
    task.snapshotContract &&
    task.bias &&
    Array.isArray(task.assertions);
  if (!complete) {
    errors.push(
      issue("$", "fixture, preconditions, effects, assertions, snapshotContract and bias are required")
    );
  }
  return { valid: !errors.length, errors };
}

export function validateOrThrow(value, validator, label = "value") {
  const result = validator(value);
  if (!result.valid) {
    const detail = result.errors.map(error => `${error.path}: ${error.message}`).join("; ");
    throw new Error(`${label} invalid: ${detail}`);
  }
  return value;
}

export { safeDiagnostic };
