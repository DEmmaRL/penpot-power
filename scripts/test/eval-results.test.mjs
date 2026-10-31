import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateStats } from "../../evals/stats.mjs";
import { readResults, selectCanonicalAttempts, stringifyJsonl } from "../../evals/results.mjs";

test("results preserve unavailable rows and supersede retried attempts", () => { const text = [JSON.stringify({ schemaVersion: 2, rowContractVersion: 2, attemptId: "a", taskId: "T01", arm: "direct-mcp", status: "excluded", pass: false, retryOf: "a", reason: "connection", evidence: {} }), JSON.stringify({ schemaVersion: 2, rowContractVersion: 2, attemptId: "b", taskId: "T01", arm: "direct-mcp", status: "unavailable", pass: false, reason: "live-pending", evidence: {} })].join("\n"); const parsed = readResults(text, "jsonl"); assert.equal(parsed.invalid.length, 0); assert.equal(selectCanonicalAttempts(parsed.rows).length, 1); assert.equal(parsed.rows[1].row.status, "unavailable"); });

test("stats count every valid attempt but Wilson only uses canonical attempts", () => {
  const row = (attemptId, status, pass, extra = {}) => ({ schemaVersion: 2, rowContractVersion: 2, attemptId, taskId: "T01", arm: "direct-mcp", status, pass, evidence: {}, ...extra });
  const report = aggregateStats(stringifyJsonl([
    row("a", "unavailable", null, { reason: "live-pending" }),
    row("b", "excluded", false, { retryOf: "a", reason: "retry" }),
    row("c", "pass", true),
    row("d", "fail", false, { retryOf: "c" }),
    row("e", "pass", true, { retryOf: "d" })
  ]), { format: "jsonl" });
  assert.equal(report.denominators.attemptN, 5);
  assert.equal(report.denominators.unavailableN, 1);
  assert.equal(report.denominators.excludedN, 1);
  assert.equal(report.denominators.includedN, 1);
  assert.equal(report.denominators.passN, 1);
  assert.equal(report.denominators.wilson95.total, 1);
});

test("pairing requires complete equal identity and compatible provenance", () => {
  const provenance = arm => ({ arm, family: "official", server: "official-mcp", poolingGroup: "official-mcp", pluginApiContract: "contract", client: "client", model: "model", commit: "commit", live: false });
  const row = (arm, pass, extra = {}) => ({ schemaVersion: 2, rowContractVersion: 2, attemptId: `${arm}-a`, pairId: "pair-1", taskId: "T01", arm, fixtureManifestHash: "fixture-1", prompt: "same prompt", protocol: "protocol-v2", poolingGroup: "official-mcp", provenance: provenance(arm), status: pass ? "pass" : "fail", pass, evidence: {}, ...extra });
  const paired = aggregateStats(stringifyJsonl([row("direct-mcp", true), row("mcp-power", false)]), { format: "jsonl" });
  assert.equal(paired.paired.length, 1);
  const mismatched = aggregateStats(stringifyJsonl([row("direct-mcp", true), row("mcp-power", false, { protocol: "protocol-other" })]), { format: "jsonl" });
  assert.equal(mismatched.paired.length, 0);
  const incomplete = aggregateStats(stringifyJsonl([row("direct-mcp", true, { provenance: { arm: "direct-mcp" } }), row("mcp-power", false)]), { format: "jsonl" });
  assert.equal(incomplete.paired.length, 0);
});
