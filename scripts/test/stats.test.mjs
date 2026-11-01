import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateStats } from "../../evals/stats.mjs";
import { stringifyJsonl } from "../../evals/results.mjs";

function resultRow(id, status, pass, extra = {}) {
  return {
    schemaVersion: 2,
    rowContractVersion: 2,
    attemptId: id,
    taskId: "T01",
    arm: "direct-mcp",
    status,
    pass,
    evidence: {},
    ...extra
  };
}

test("stats keeps unavailable out of included denominator and warns small samples", () => {
  const report = aggregateStats(
    stringifyJsonl([
      resultRow("a", "pass", true),
      resultRow("b", "unavailable", false, { reason: "live-pending" })
    ]),
    { format: "jsonl" }
  );

  assert.equal(report.denominators.includedN, 1);
  assert.equal(report.denominators.unavailableN, 1);
  assert.ok(report.warnings.includes("small_sample"));
  assert.ok(report.warnings.includes("unavailable_arm"));
});

test("invalid rows block aggregation", () => {
  const report = aggregateStats('{"bad":true}\n', { format: "jsonl" });
  assert.equal(report.blocked, true);
  assert.ok(report.warnings.includes("invalid_rows_block_aggregation"));
});

test("stats never emit a causal or superiority claim", () => {
  const report = aggregateStats(stringifyJsonl([resultRow("a", "pass", true)]), { format: "jsonl" });
  assert.equal(report.claims.causal, false);
  assert.equal(report.claims.superiority, false);
});
