import { createHash } from "node:crypto";
import { assertNoSecrets, redact } from "./redaction.mjs";

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortValue(value[key])]));
}

export function canonicalize(value, options = {}) {
  const safe = options.redact ? redact(value) : value;
  const secretPaths = assertNoSecrets(safe);
  if (secretPaths.length) throw new Error(`Secrets are not allowed at ${secretPaths.join(", ")}`);
  return JSON.stringify(sortValue(safe));
}

export function canonicalHash(value, algorithm = "sha256") {
  return createHash(algorithm).update(canonicalize(value)).digest("hex");
}

export function parseCanonicalJson(text) {
  if (typeof text !== "string") throw new Error("Canonical JSON input must be a string.");
  const value = JSON.parse(text);
  if (canonicalize(value) !== text.trim()) throw new Error("JSON is not canonical.");
  return value;
}
