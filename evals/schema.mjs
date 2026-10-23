import { safeDiagnostic, assertNoSecrets } from "./redaction.mjs";

export const SUPPORTED_SCHEMA_VERSION = 2;
export const VERSION_CONTRACT = Object.freeze({ schemaVersion: 2, tasksVersion: 2, harnessVersion: 2 });
export const LIMITS = Object.freeze({ id: 128, name: 256, diagnostic: 500, rows: 100000 });
const STATUSES = new Set(["pass", "fail", "unavailable", "excluded", "invalid"]);
const ARMS = new Set(["direct-mcp", "mcp-power", "ai-kit", "ai-kit-power", "local-mcp"]);

function issue(path, message, code = "invalid") { return { path, code, message }; }
function object(value, path) { if (!value || typeof value !== "object" || Array.isArray(value)) return [issue(path, "must be an object")]; return []; }
function knownKeys(value, keys, path) { return Object.keys(value).filter(k => !keys.has(k)).map(k => issue(`${path}.${k}`, "unknown key")); }
function stringField(value, key, path, required = false, max = LIMITS.name) {
  if (value[key] == null) return required ? [issue(`${path}.${key}`, "is required")] : [];
  return typeof value[key] === "string" && value[key].length > 0 && value[key].length <= max ? [] : [issue(`${path}.${key}`, `must be a non-empty string of at most ${max} characters`)];
}

export function validateManifest(manifest) {
  const errors = [...object(manifest, "$"), ...knownKeys(manifest || {}, new Set(["schemaVersion", "tasksVersion", "rowContract", "harnessVersion", "manifestId", "arms", "tasks", "fixtures", "provenance", "pluginApiContract"]), "$")];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return { valid: false, errors };
  if (manifest.schemaVersion !== 2) errors.push(issue("$.schemaVersion", "must be 2", "unsupported-version"));
  if (manifest.tasksVersion !== 2) errors.push(issue("$.tasksVersion", "must be 2", "unsupported-version"));
  if (manifest.rowContract?.version !== 2) errors.push(issue("$.rowContract.version", "must be 2", "unsupported-version"));
  if (manifest.harnessVersion !== 2) errors.push(issue("$.harnessVersion", "must be 2", "unsupported-version"));
  errors.push(...stringField(manifest, "manifestId", "$", true, LIMITS.id));
  if (!Array.isArray(manifest.arms) || manifest.arms.length === 0) errors.push(issue("$.arms", "must contain at least one arm"));
  else manifest.arms.forEach((arm, i) => { if (!ARMS.has(arm.id)) errors.push(issue(`$.arms[${i}].id`, "unknown arm")); if (!arm.provenance) errors.push(issue(`$.arms[${i}].provenance`, "is required")); });
  if (manifest.arms?.some(a => a.id === "local-mcp") && manifest.arms.some(a => ["direct-mcp", "mcp-power", "ai-kit", "ai-kit-power"].includes(a.id)) && manifest.poolingGroup === "shared") errors.push(issue("$.poolingGroup", "local-mcp cannot share an official arm pooling group"));
  const secretPaths = assertNoSecrets(manifest);
  secretPaths.forEach(path => errors.push(issue(path, "secret is not allowed", "secret")));
  return { valid: errors.length === 0, errors };
}

export function validateResultRow(row) {
  const errors = [...object(row, "$"), ...knownKeys(row || {}, new Set(["schemaVersion", "rowContractVersion", "attemptId", "pairId", "taskId", "arm", "status", "pass", "error", "reason", "retryOf", "intervention", "evidence", "fixtureManifestHash", "snapshot", "provenance", "diagnostics"]), "$")];
  if (!row || typeof row !== "object" || Array.isArray(row)) return { valid: false, errors };
  if (row.schemaVersion !== 2) errors.push(issue("$.schemaVersion", "must be 2", "unsupported-version"));
  if (row.rowContractVersion !== 2) errors.push(issue("$.rowContractVersion", "must be 2", "unsupported-version"));
  errors.push(...stringField(row, "attemptId", "$", true, LIMITS.id), ...stringField(row, "taskId", "$", true, LIMITS.id));
  if (!ARMS.has(row.arm)) errors.push(issue("$.arm", "unknown arm"));
  if (!STATUSES.has(row.status)) errors.push(issue("$.status", "unknown status"));
  if (typeof row.pass !== "boolean") errors.push(issue("$.pass", "must be boolean"));
  if (row.status === "pass" && (!row.pass || !row.evidence)) errors.push(issue("$.evidence", "pass requires evidence"));
  if (row.status === "fail" && (row.pass || !row.evidence)) errors.push(issue("$.evidence", "fail requires negative evidence"));
  if (row.status === "unavailable" && row.pass) errors.push(issue("$.pass", "unavailable cannot pass"));
  if (row.status === "excluded" && (!row.retryOf || !row.reason)) errors.push(issue("$", "excluded requires retryOf and reason"));
  assertNoSecrets(row).forEach(path => errors.push(issue(path, "secret is not allowed", "secret")));
  return { valid: errors.length === 0, errors };
}

export function validateSnapshot(snapshot) {
  const errors = [...object(snapshot, "$"), ...knownKeys(snapshot || {}, new Set(["schemaVersion", "snapshotId", "complete", "pageId", "fingerprint", "shapes", "capturedAt", "diagnostics"]), "$")];
  if (errors.length) return { valid: false, errors };
  if (snapshot.schemaVersion !== 2) errors.push(issue("$.schemaVersion", "must be 2", "unsupported-version"));
  errors.push(...stringField(snapshot, "snapshotId", "$", true, LIMITS.id));
  if (typeof snapshot.complete !== "boolean") errors.push(issue("$.complete", "must be boolean"));
  if (snapshot.complete && !snapshot.fingerprint) errors.push(issue("$.fingerprint", "complete snapshot requires fingerprint"));
  return { valid: errors.length === 0, errors };
}

export function validateTask(task) {
  const errors = [...object(task, "$"), ...knownKeys(task || {}, new Set(["id", "version", "category", "prompt", "verifierId", "verifierVersion", "fixture", "preconditions", "effects", "snapshotContract", "bias", "control"]), "$")];
  if (errors.length) return { valid: false, errors };
  errors.push(...stringField(task, "id", "$", true, LIMITS.id), ...stringField(task, "verifierId", "$", true, LIMITS.id));
  if (task.version !== 2 || task.verifierVersion !== 2) errors.push(issue("$.version", "task and verifier versions must be 2", "unsupported-version"));
  if (typeof task.prompt !== "string" || !task.prompt) errors.push(issue("$.prompt", "is required"));
  return { valid: errors.length === 0, errors };
}

export function validateOrThrow(value, validator, label = "value") {
  const result = validator(value);
  if (!result.valid) throw new Error(`${label} invalid: ${result.errors.map(e => `${e.path}: ${e.message}`).join("; ")}`);
  return value;
}

export { safeDiagnostic, STATUSES, ARMS };
