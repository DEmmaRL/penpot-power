import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateStats } from "../../evals/stats.mjs";
import { readResults, selectCanonicalAttempts, stringifyJsonl } from "../../evals/results.mjs";

function resultRow(attemptId, status, pass, extra = {}) {
  return {
    schemaVersion: 2,
    rowContractVersion: 2,
    attemptId,
    taskId: "T01",
    arm: "direct-mcp",
    status,
    pass,
    evidence: {},
    ...extra
  };
}

test("results preserve unavailable rows and supersede retried attempts", () => {
  const text = [
    resultRow("a", "excluded", false, { retryOf: "a", reason: "connection" }),
    resultRow("b", "unavailable", false, { reason: "live-pending" })
  ]
    .map(row => JSON.stringify(row))
    .join("\n");

  const parsed = readResults(text, "jsonl");
  assert.equal(parsed.invalid.length, 0);
  assert.equal(selectCanonicalAttempts(parsed.rows).length, 1);
  assert.equal(parsed.rows[1].row.status, "unavailable");
});

test("stats count every valid attempt but Wilson only uses canonical attempts", () => {
  const report = aggregateStats(
    stringifyJsonl([
      resultRow("a", "unavailable", null, { reason: "live-pending" }),
      resultRow("b", "excluded", false, { retryOf: "a", reason: "retry" }),
      resultRow("c", "pass", true),
      resultRow("d", "fail", false, { retryOf: "c" }),
      resultRow("e", "pass", true, { retryOf: "d" })
    ]),
    { format: "jsonl" }
  );

  assert.equal(report.denominators.attemptN, 5);
  assert.equal(report.denominators.unavailableN, 1);
  assert.equal(report.denominators.excludedN, 1);
  assert.equal(report.denominators.includedN, 1);
  assert.equal(report.denominators.passN, 1);
  assert.equal(report.denominators.wilson95.total, 1);
});

test("pairing requires complete equal identity and compatible provenance", () => {
  const provenance = arm => ({
    arm,
    family: "official",
    server: "official-mcp",
    poolingGroup: "official-mcp",
    pluginApiContract: "contract",
    client: "client",
    model: "model",
    commit: "commit",
    live: false
  });

  const pairRow = (arm, pass, extra = {}) => ({
    schemaVersion: 2,
    rowContractVersion: 2,
    attemptId: `${arm}-a`,
    pairId: "pair-1",
    taskId: "T01",
    arm,
    fixtureManifestHash: "fixture-1",
    prompt: "same prompt",
    protocol: "protocol-v2",
    poolingGroup: "official-mcp",
    provenance: provenance(arm),
    status: pass ? "pass" : "fail",
    pass,
    evidence: {},
    ...extra
  });

  const paired = aggregateStats(stringifyJsonl([pairRow("direct-mcp", true), pairRow("mcp-power", false)]), {
    format: "jsonl"
  });
  assert.equal(paired.paired.length, 1);

  const mismatched = aggregateStats(
    stringifyJsonl([pairRow("direct-mcp", true), pairRow("mcp-power", false, { protocol: "protocol-other" })]),
    { format: "jsonl" }
  );
  assert.equal(mismatched.paired.length, 0, "a differing protocol must not be paired");

  const incomplete = aggregateStats(
    stringifyJsonl([
      pairRow("direct-mcp", true, { provenance: { arm: "direct-mcp" } }),
      pairRow("mcp-power", false)
    ]),
    { format: "jsonl" }
  );
  assert.equal(incomplete.paired.length, 0, "partial provenance must not be paired");
});
