import { canonicalHash } from "./canonical-json.mjs";
import { ARMS } from "./schema.mjs";
export const ARM_PROVENANCE = Object.freeze({
  "direct-mcp": { family: "official", server: "official-mcp", poolingGroup: "official-mcp", requiresLive: true },
  "mcp-power": { family: "official", server: "official-mcp", poolingGroup: "official-mcp", requiresLive: true },
  "ai-kit": { family: "official", server: "ai-kit", poolingGroup: "official-mcp", requiresLive: true },
  "ai-kit-power": { family: "official", server: "ai-kit", poolingGroup: "official-mcp", requiresLive: true },
  "local-mcp": { family: "local", server: "local-mcp", poolingGroup: "local-mcp", requiresLive: true }
});
export function createProvenance(arm, input = {}) { if (!ARMS.has(arm) || !ARM_PROVENANCE[arm]) throw new Error(`Unknown arm "${arm}"`); const base = ARM_PROVENANCE[arm]; return { arm, family: base.family, server: input.server || base.server, poolingGroup: input.poolingGroup || base.poolingGroup, pluginApiContract: input.pluginApiContract || "not-verified", client: input.client || "not-verified", model: input.model || "not-verified", commit: input.commit || "not-verified", live: Boolean(input.live), ...input }; }
export function provenanceHash(provenance) { return canonicalHash(provenance); }
export function poolingGroupForArm(arm) { if (!ARM_PROVENANCE[arm]) throw new Error(`Unknown arm "${arm}"`); return ARM_PROVENANCE[arm].poolingGroup; }
export function assertArmSeparation(arms) { const groups = new Map(); for (const arm of arms) { if (!ARM_PROVENANCE[arm.id]) throw new Error(`Unknown arm "${arm.id}"`); const group = arm.poolingGroup || arm.provenance?.poolingGroup || ARM_PROVENANCE[arm.id].poolingGroup; if (arm.id === "local-mcp" && (group === "official-mcp" || group === "official")) throw new Error("local-mcp cannot pool with official arms"); groups.set(arm.id, group); } return groups; }
