import { parseCsvObjects } from "./csv.mjs";
import { validateResultRow } from "./schema.mjs";
const aliases = { task: "taskId", arm: "arm", pass: "pass", status: "status", retry: "retryOf" };
const bool = value => /^(true|1|yes|pass)$/i.test(String(value || ""));
function legacyRow(row, index) { const pass = bool(row.pass); return { schemaVersion: 2, rowContractVersion: 2, attemptId: `legacy-${index + 1}`, taskId: row.taskId || row.task || "", arm: row.arm || "", pass, status: pass ? "pass" : "fail", evidence: { legacy: true }, diagnostics: ["incompleteManifest"], ...(row.retryOf || row.retry ? { retryOf: row.retryOf || row.retry } : {}) }; }
export function readJsonl(text) {
  return String(text).split(/\r?\n/).filter(Boolean).map((line, i) => {
    try {
      const row = JSON.parse(line); const result = validateResultRow(row);
      return result.valid ? { valid: true, row } : { valid: false, row, errors: result.errors };
    } catch { return { valid: false, errors: [{ path: `$[${i}]`, message: "invalid JSON" }] }; }
  });
}
export function readCsv(text) { try { return parseCsvObjects(text).map((row, i) => { const mapped = Object.fromEntries(Object.entries(row).map(([key, value]) => [aliases[key] || key, value])); return { valid: true, row: legacyRow(mapped, i) }; }); } catch (error) { return [{ valid: false, errors: [{ path: "$", message: error.message }] }]; } }
export function readResults(text, format = "auto") { const selected = format === "csv" || (format === "auto" && !String(text).trimStart().startsWith("{")) ? readCsv(text) : readJsonl(text); return { rows: selected, incompleteManifest: selected.some(item => item.row?.diagnostics?.includes("incompleteManifest")), invalid: selected.filter(item => !item.valid) }; }
export function selectCanonicalAttempts(rows) { const valid = rows.filter(item => item.valid).map(item => item.row); const superseded = new Set(valid.filter(row => row.retryOf).map(row => row.retryOf)); return valid.filter(row => !superseded.has(row.attemptId) && row.status !== "excluded"); }
export function stringifyJsonl(rows) { return rows.map(row => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : ""); }
