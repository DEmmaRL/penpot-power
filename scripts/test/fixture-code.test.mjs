import { test } from "node:test";
import assert from "node:assert/strict";
import { generateFixtureResetCodeV2 } from "../../evals/fixture-code.mjs";
import { generateFixtureResetCode } from "../eval-harness.mjs";

test("V2 fixture reset requires page, recipe, manifest hash, and fingerprint", () => {
  assert.throws(() => generateFixtureResetCodeV2({}), /expectedPageId/);
  const code = generateFixtureResetCodeV2({ expectedPageId: "p", recipeVersion: "2", fixtureManifestHash: "h", expectedFingerprint: "f" });
  assert.match(code, /status: "partial_failure"/);
  assert.match(code, /page\.id !== "p"/);
  assert.match(code, /status === "ambiguous"/);
});

test("legacy reset wrapper remains available", () => assert.match(generateFixtureResetCode(), /EVAL_FIX_Board/));
