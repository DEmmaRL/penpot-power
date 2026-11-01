import { test } from "node:test";
import assert from "node:assert/strict";
import { artifactForTask, listShellArtifacts } from "../../evals/verifiers/shell.mjs";

test("shell verifier accepts only declared artifact IDs", () => {
  assert.equal(listShellArtifacts().length, 2);
  assert.throws(() => artifactForTask("../../package.json"), /closed shell artifact/);
  assert.throws(() => artifactForTask("T01"), /closed shell artifact/);
});

test("declared artifact paths stay inside evals/out", () => {
  for (const artifact of listShellArtifacts()) {
    assert.match(artifact.path, /^evals\/out\//);
    assert.doesNotMatch(artifact.path, /\.\./);
  }
});
