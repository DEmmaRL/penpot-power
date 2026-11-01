// Evaluation arms.
//
// Scope is deliberately two arms: the comparison the power actually makes a
// claim about, differing only in whether the power is installed. Running them
// is 2 arms x 13 tasks x 3 repetitions = 78 sessions, which one maintainer can
// complete. Additional arms (an AI Kit comparison, or the local MCP server with
// its extra import_image tool) belong in a separate pooling group and should
// only be registered once the two-arm comparison has real data.
import { canonicalHash } from "./canonical-json.mjs";
import { ARMS } from "./schema.mjs";

export const ARM_PROVENANCE = Object.freeze({
  "direct-mcp": { family: "official", server: "official-mcp", poolingGroup: "official-mcp", requiresLive: true },
  "mcp-power": { family: "official", server: "official-mcp", poolingGroup: "official-mcp", requiresLive: true }
});

export function createProvenance(arm, input = {}) {
  if (!ARMS.has(arm) || !ARM_PROVENANCE[arm]) throw new Error(`Unknown arm "${arm}"`);
  const base = ARM_PROVENANCE[arm];
  return {
    arm,
    family: base.family,
    server: input.server || base.server,
    poolingGroup: input.poolingGroup || base.poolingGroup,
    pluginApiContract: input.pluginApiContract || "not-verified",
    client: input.client || "not-verified",
    model: input.model || "not-verified",
    commit: input.commit || "not-verified",
    live: Boolean(input.live),
    ...input
  };
}

export function provenanceHash(provenance) {
  return canonicalHash(provenance);
}

export function poolingGroupForArm(arm) {
  if (!ARM_PROVENANCE[arm]) throw new Error(`Unknown arm "${arm}"`);
  return ARM_PROVENANCE[arm].poolingGroup;
}

/**
 * An arm may not be pooled into a group other than its registered one.
 * Comparing across servers or client families inside one denominator would
 * attribute a server difference to the power.
 */
export function assertArmSeparation(arms) {
  const groups = new Map();
  for (const arm of arms) {
    const registered = ARM_PROVENANCE[arm.id];
    if (!registered) throw new Error(`Unknown arm "${arm.id}"`);
    const group = arm.poolingGroup || arm.provenance?.poolingGroup || registered.poolingGroup;
    if (group !== registered.poolingGroup) {
      throw new Error(`Arm "${arm.id}" cannot pool with "${group}"; it belongs to "${registered.poolingGroup}"`);
    }
    groups.set(arm.id, group);
  }
  return groups;
}
