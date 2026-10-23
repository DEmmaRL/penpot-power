import { canonicalHash } from "./canonical-json.mjs";
import { ARMS } from "./schema.mjs";

export const ARM_PROVENANCE = Object.freeze({
  "direct-mcp": { family: "official", server: "official-mcp", requiresLive: true },
  "mcp-power": { family: "official", server: "official-mcp", requiresLive: true },
  "ai-kit": { family: "official", server: "ai-kit", requiresLive: true },
  "ai-kit-power": { family: "official", server: "ai-kit", requiresLive: true },
  "local-mcp": { family: "local", server: "local-mcp", requiresLive: true }
});

export function createProvenance(arm, input = {}) {
  if (!ARMS.has(arm) || !ARM_PROVENANCE[arm]) throw new Error(`Unknown arm "${arm}"`);
  const base = ARM_PROVENANCE[arm];
  return { arm, family: base.family, server: input.server || base.server, pluginApiContract: input.pluginApiContract || "not-verified", client: input.client || "not-verified", model: input.model || "not-verified", commit: input.commit || "not-verified", live: Boolean(input.live), ...input };
}

export function provenanceHash(provenance) { return canonicalHash(provenance); }
export function assertArmSeparation(arms) {
  const groups = new Map();
  for (const arm of arms) { if (!ARM_PROVENANCE[arm.id]) throw new Error(`Unknown arm "${arm.id}"`); const group = arm.poolingGroup || arm.family || ARM_PROVENANCE[arm.id].family; if (arm.id === "local-mcp" && group === "official") throw new Error("local-mcp cannot pool with official arms"); groups.set(arm.id, group); }
  return groups;
}
