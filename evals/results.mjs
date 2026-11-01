// JSONL v2 result rows. Every row is schema-validated and redacted on read, so
// nothing reaches the statistics layer without a checked contract.
import { canonicalHash } from "./canonical-json.mjs";
import { validateResultRow } from "./schema.mjs";
import { redact, safeDiagnostic } from "./redaction.mjs";

function promptHash(row) {
  return typeof row.prompt === "string" ? canonicalHash(row.prompt) : row.promptHash;
}

function safeResultRow(row) {
  const safe = redact(row);
  const hash = promptHash(row);
  return hash ? { ...safe, promptHash: hash } : safe;
}

export function readJsonl(text) {
  return String(text)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line, index) => {
      let row;
      try {
        row = safeResultRow(JSON.parse(line));
      } catch (error) {
        return { valid: false, errors: [safeDiagnostic(error, { path: `$[${index}]`, code: "invalid-json" })] };
      }
      const result = validateResultRow(row);
      if (result.valid) return { valid: true, row };
      return {
        valid: false,
        row,
        errors: result.errors.map(error => safeDiagnostic(error.message, { path: error.path }))
      };
    });
}

export function readResults(text, format = "jsonl") {
  if (format !== "jsonl" && format !== "auto") {
    throw new Error(`Unsupported result format "${format}". Only JSONL v2 is supported.`);
  }
  const rows = readJsonl(text);
  return {
    rows,
    incompleteManifest: rows.some(item => item.row?.diagnostics?.includes("incompleteManifest")),
    invalid: rows.filter(item => !item.valid)
  };
}

/**
 * One canonical attempt per scheduled run: a retried attempt supersedes the
 * attempt it names, and excluded attempts never count. Superseded and excluded
 * rows stay in the input so the denominators can still report them.
 */
export function selectCanonicalAttempts(rows) {
  const valid = rows.filter(item => item.valid).map(item => item.row);
  const superseded = new Set(valid.filter(row => row.retryOf).map(row => row.retryOf));
  return valid.filter(row => !superseded.has(row.attemptId) && row.status !== "excluded");
}

export function stringifyJsonl(rows) {
  const safeRows = rows.map(row => safeResultRow(row));
  return safeRows.map(row => JSON.stringify(row)).join("\n") + (safeRows.length ? "\n" : "");
}
