import { test } from "node:test";
import assert from "node:assert/strict";
import { createManifest, createReadOnlyProbe, PLUGIN_API_OPERATION_FORMS, validateAndHashManifest } from "../../evals/manifest.mjs";
import { createProvenance, assertArmSeparation } from "../../evals/arms.mjs";

test("manifest carries explicit provenance and stable hash", () => { const manifest = createManifest({ manifestId: "m", arms: [{ id: "mcp-power" }] }); assert.equal(manifest.schemaVersion, 2); assert.equal(manifest.arms[0].provenance.live, false); assert.equal(validateAndHashManifest(manifest), manifest.manifestHash); });
test("local MCP stays separate from official pooling", () => { assert.throws(() => assertArmSeparation([{ id: "local-mcp", poolingGroup: "official" }]), /cannot pool/); assert.equal(createProvenance("ai-kit").family, "official"); });

test("Plugin API probe requires declared shapes and callable methods", () => {
  assert.equal(PLUGIN_API_OPERATION_FORMS.currentPage, "object");
  assert.equal(PLUGIN_API_OPERATION_FORMS["penpot.createText"], "method");
  const run = (penpot, penpotUtils) => new Function("penpot", "penpotUtils", `return (function () { ${createReadOnlyProbe({ operations: ["currentPage", "penpotUtils.findShapes", "penpot.createText"] })} })();`)(penpot, penpotUtils);
  const available = run({ currentPage: { id: "page", name: "Page" }, createText() {} }, { findShapes() {} });
  assert.equal(available.status, "available");
  assert.equal(available.pluginApiContract.liveRequired, true);
  const unavailable = run({ currentPage: { id: "page", name: "Page" }, createText: {} }, { findShapes() {} });
  assert.equal(unavailable.status, "unavailable");
  assert.deepEqual(unavailable.incompatibleOperations, ["penpot.createText"]);
  assert.equal(unavailable.pluginApiContract.liveRequired, true);
});
