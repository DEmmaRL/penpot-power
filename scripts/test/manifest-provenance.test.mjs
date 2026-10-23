import { test } from "node:test";
import assert from "node:assert/strict";
import { createManifest, validateAndHashManifest } from "../../evals/manifest.mjs";
import { createProvenance, assertArmSeparation } from "../../evals/arms.mjs";

test("manifest carries explicit provenance and stable hash", () => {
  const manifest = createManifest({ manifestId: "m", arms: [{ id: "mcp-power" }] });
  assert.equal(manifest.schemaVersion, 2);
  assert.equal(manifest.arms[0].provenance.live, false);
  assert.equal(validateAndHashManifest(manifest), manifest.manifestHash);
});

test("local MCP stays separate from official pooling", () => {
  assert.throws(() => assertArmSeparation([{ id: "local-mcp", poolingGroup: "official" }]), /cannot pool/);
  assert.equal(createProvenance("ai-kit").family, "official");
});
