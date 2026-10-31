import { canonicalHash } from "./canonical-json.mjs";
import { validateManifest, VERSION_CONTRACT, validateOrThrow } from "./schema.mjs";
import { createProvenance, assertArmSeparation } from "./arms.mjs";

export const PLUGIN_API_OPERATION_FORMS = Object.freeze({
  currentPage: "object",
  "penpot.library.local.colors": "collection",
  "penpotUtils.findShapes": "method",
  "penpot.createText": "method",
  "penpot.createBoard": "method",
  "penpot.createRectangle": "method",
  "penpot.createShapeFromSvg": "method",
  "penpotUtils.importImage": "method",
  "penpot.uploadMediaUrl": "method",
  "penpot.createEllipse": "method"
});

export const pluginApiContract = Object.freeze({ version: "not-verified", status: "unavailable", operations: [], operationForms: {}, liveRequired: true });

function contractValue(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return {
      version: value.version || "not-verified",
      status: value.status || "unavailable",
      operations: Array.isArray(value.operations) ? [...value.operations] : [],
      operationForms: value.operationForms && typeof value.operationForms === "object" && !Array.isArray(value.operationForms) ? { ...value.operationForms } : {},
      liveRequired: value.liveRequired !== false
    };
  }
  return { ...pluginApiContract };
}

export function createReadOnlyProbe(options = {}) {
  const expectedPageId = options.expectedPageId != null ? JSON.stringify(options.expectedPageId) : "null";
  const operations = options.operations || options.requiredOperations || ["currentPage", "penpotUtils.findShapes"];
  if (!Array.isArray(operations) || operations.some(operation => typeof operation !== "string" || !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(operation))) throw new Error("operations must be a list of safe API paths");
  const operationForms = Object.fromEntries(operations.map(operation => [operation, PLUGIN_API_OPERATION_FORMS[operation] || "method"]));
  return [
    `const requiredOperations = ${JSON.stringify(operations)};`,
    `const expectedOperationForms = ${JSON.stringify(operationForms)};`,
    `const resolveOperation = operation => { const parts = operation.split("."); if (operation === "currentPage") return penpot.currentPage; let value = parts[0] === "penpot" ? penpot : parts[0] === "penpotUtils" ? penpotUtils : undefined; for (const part of parts.slice(1)) value = value == null ? undefined : value[part]; return value; };`,
    `const compatibleOperation = (operation, value) => { const form = expectedOperationForms[operation]; if (form === "method") return typeof value === "function"; if (form === "object") return value !== null && typeof value === "object" && !Array.isArray(value); if (form === "collection") return Array.isArray(value) || (value !== null && typeof value === "object"); return false; };`,
    `if (!penpot.currentPage) return { status: "unavailable", reason: "no_page", pluginApiContract: { version: "not-verified", status: "unavailable", operations: requiredOperations, operationForms: expectedOperationForms, liveRequired: true } };`,
    `const incompatibleOperations = requiredOperations.filter(operation => !compatibleOperation(operation, resolveOperation(operation)));`,
    `if (incompatibleOperations.length) return { status: "unavailable", reason: "plugin-api-operation-incompatible", incompatibleOperations, pluginApiContract: { version: "not-verified", status: "unavailable", operations: requiredOperations, operationForms: expectedOperationForms, liveRequired: true } };`,
    `if (${expectedPageId} !== null && penpot.currentPage.id !== ${expectedPageId}) return { status: "unexpected", reason: "wrong_page", pluginApiContract: { version: "not-verified", status: "unavailable", operations: requiredOperations, operationForms: expectedOperationForms, liveRequired: true } };`,
    `return { status: "available", pageId: penpot.currentPage.id, page: penpot.currentPage.name, pluginApiContract: { version: "not-verified", status: "available", operations: requiredOperations, operationForms: expectedOperationForms, liveRequired: true } };`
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
