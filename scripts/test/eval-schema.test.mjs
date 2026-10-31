import { test } from "node:test";
import assert from "node:assert/strict";
import { validateManifest, validateResultRow, validateSnapshot } from "../../evals/schema.mjs";

test("schema rejects incompatible versions and unknown keys with paths", () => {
  const result = validateResultRow({ schemaVersion: 1, rowContractVersion: 2, attemptId: "a", taskId: "T01", arm: "direct-mcp", status: "pass", pass: true, evidence: {}, extra: true });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.path === "$.schemaVersion"));
  assert.ok(result.errors.some(error => error.path === "$.extra"));
});

test("schema enforces result state relationships and complete snapshots", () => {
  assert.equal(validateResultRow({ schemaVersion: 2, rowContractVersion: 2, attemptId: "a", taskId: "T01", arm: "direct-mcp", status: "unavailable", pass: true }).valid, false);
  assert.equal(validateSnapshot({ schemaVersion: 2, snapshotId: "s", complete: true, pageId: "p" }).valid, false);
});

test("schema preserves V2 identity and provenance fields", () => {
  const result = validateResultRow({ schemaVersion: 2, rowContractVersion: 2, attemptId: "a", taskId: "T01", arm: "direct-mcp", prompt: "same task", protocol: "v2", fixtureManifestHash: "fixture", poolingGroup: "official-mcp", provenance: { arm: "direct-mcp" }, status: "fail", pass: false, evidence: { negative: true } });
  assert.equal(result.valid, true);
});

test("manifest rejects secrets and unsupported arms", () => {
  const result = validateManifest({ schemaVersion: 2, tasksVersion: 2, rowContract: { version: 2 }, harnessVersion: 2, manifestId: "m", arms: [{ id: "bad", provenance: { authorization: "Bearer secret" } }] });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.code === "secret"));
});
