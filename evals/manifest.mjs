import { canonicalHash } from "./canonical-json.mjs";
import { validateManifest, VERSION_CONTRACT, validateOrThrow } from "./schema.mjs";
import { createProvenance, assertArmSeparation } from "./arms.mjs";

export const pluginApiContract = Object.freeze({ version: "not-verified", status: "unavailable", operations: [], liveRequired: true });

function contractValue(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return { version: value.version || "not-verified", status: value.status || "unavailable", operations: Array.isArray(value.operations) ? [...value.operations] : [], liveRequired: value.liveRequired !== false };
  return { ...pluginApiContract };
}

export function createReadOnlyProbe(options = {}) {
  const expectedPageId = options.expectedPageId ? JSON.stringify(options.expectedPageId) : "null";
  const operations = options.operations || options.requiredOperations || ["currentPage", "penpotUtils.findShapes"];
  if (!Array.isArray(operations) || operations.some(operation => typeof operation !== "string" || !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(operation))) throw new Error("operations must be a list of safe API paths");
  return [
    `if (!penpot.currentPage) return { status: "unavailable", reason: "no_page" };`,
    `if (${expectedPageId} !== null && penpot.currentPage.id !== ${expectedPageId}) return { status: "unexpected", reason: "wrong_page" };`,
    `const requiredOperations = ${JSON.stringify(operations)};`,
    `const operationAvailable = operation => { const parts = operation.split("."); let value = parts[0] === "penpot" ? penpot : parts[0] === "penpotUtils" ? penpotUtils : undefined; for (const part of parts.slice(1)) value = value == null ? undefined : value[part]; return typeof value === "function" || value !== undefined; };`,
    `const missingOperations = requiredOperations.filter(operation => !operationAvailable(operation));`,
    `if (missingOperations.length) return { status: "unavailable", reason: "plugin-api-operation-missing", missingOperations, pluginApiContract: { version: "not-verified", status: "unavailable", operations: requiredOperations, liveRequired: true } };`,
    `return { status: "available", pageId: penpot.currentPage.id, page: penpot.currentPage.name, pluginApiContract: { version: "not-verified", status: "available", operations: requiredOperations, liveRequired: true } };`
  ].join("\n");
}

export function createManifest(input = {}) {
  const arms = (input.arms || []).map(arm => ({ ...arm, provenance: arm.provenance || createProvenance(arm.id, arm) }));
  assertArmSeparation(arms);
  const manifest = { ...VERSION_CONTRACT, manifestId: input.manifestId || "manifest-v2", rowContract: { version: 2, format: "jsonl" }, arms, tasks: input.tasks || [], fixtures: input.fixtures || {}, pluginApiContract: contractValue(input.pluginApiContract), ...(input.seed == null ? {} : { seed: input.seed }), ...(input.repetitions == null ? {} : { repetitions: input.repetitions }) };
  validateOrThrow(manifest, validateManifest, "manifest");
  return { ...manifest, manifestHash: canonicalHash(manifest) };
}
export function validateAndHashManifest(manifest) { const { manifestHash: _ignored, ...unsigned } = manifest; validateOrThrow(unsigned, validateManifest, "manifest"); return canonicalHash(unsigned); }
