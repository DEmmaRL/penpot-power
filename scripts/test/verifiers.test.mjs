import { test } from "node:test";
import assert from "node:assert/strict";
import { assertCssSemantic, assertTokenExport } from "../../evals/verifiers/assertions.mjs";
import { getPenpotVerifier } from "../../evals/verifiers/penpot.mjs";
import { artifactForTask } from "../../evals/verifiers/shell.mjs";
import { loadAndValidateCatalog } from "../../evals/task-catalog.mjs";

test("CSS verifier requires semantic declarations beyond dimensions", () => {
  assert.equal(assertCssSemantic("width: 400px; height: 300px;").pass, false);
  assert.equal(assertCssSemantic(".board { width: 400px; height: 300px; display: flex; }").pass, true);
});
test("token verifier checks grouped semantic sets", () => { assert.equal(assertTokenExport({ sets: [{ name: "Core", active: true, tokensByType: [{ type: "color", tokens: [{ name: "x" }] }] }] }).pass, true); });
test("Penpot verifier is declarative and shell artifacts are closed", () => { const catalog = loadAndValidateCatalog(); assert.equal(getPenpotVerifier("T01", catalog).liveRequired, true); assert.equal(artifactForTask("T11").path, "evals/out/T11-board.css"); assert.throws(() => artifactForTask("T01"), /closed shell artifact/); });
