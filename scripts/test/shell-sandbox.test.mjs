import { test } from "node:test";
import assert from "node:assert/strict";
import { artifactForTask, listShellArtifacts } from "../../evals/verifiers/shell.mjs";
test("shell verifier accepts only declared artifact IDs", () => { assert.equal(listShellArtifacts().length, 2); assert.throws(() => artifactForTask("../../package.json"), /closed shell artifact/); });
