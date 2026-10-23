import { canonicalHash } from "./canonical-json.mjs";
import { validateManifest, VERSION_CONTRACT, validateOrThrow } from "./schema.mjs";
import { createProvenance, assertArmSeparation } from "./arms.mjs";

export const pluginApiContract = Object.freeze({ version: "not-verified", operations: ["read-only"], liveRequired: true });

export function createReadOnlyProbe(options = {}) {
  const expectedPageId = options.expectedPageId ? JSON.stringify(options.expectedPageId) : "null";
  return `if (!penpot.currentPage) return { status: "unavailable", reason: "no_page" };\nif (${expectedPageId} !== null && penpot.currentPage.id !== ${expectedPageId}) return { status: "unexpected", reason: "wrong_page" };\nreturn { status: "read-only", pageId: penpot.currentPage.id, page: penpot.currentPage.name, pluginApiContract: "not-verified" };`;
}

export function createManifest(input = {}) {
  const arms = (input.arms || []).map(arm => ({ ...arm, provenance: arm.provenance || createProvenance(arm.id, arm) }));
  assertArmSeparation(arms);
  const manifest = { ...VERSION_CONTRACT, manifestId: input.manifestId || "manifest-v2", rowContract: { version: 2, format: "jsonl" }, arms, tasks: input.tasks || [], fixtures: input.fixtures || {}, pluginApiContract: input.pluginApiContract || "not-verified" };
  validateOrThrow(manifest, validateManifest, "manifest");
  return { ...manifest, manifestHash: canonicalHash(manifest) };
}

export function validateAndHashManifest(manifest) {
  const { manifestHash: _ignored, ...unsigned } = manifest;
  validateOrThrow(unsigned, validateManifest, "manifest");
  return canonicalHash(unsigned);
}
