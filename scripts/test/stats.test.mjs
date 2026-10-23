import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateStats } from "../../evals/stats.mjs";
import { stringifyJsonl } from "../../evals/results.mjs";
const row = (id, status, pass, extra = {}) => ({ schemaVersion: 2, rowContractVersion: 2, attemptId: id, taskId: "T01", arm: "direct-mcp", status, pass, evidence: {}, ...extra });
test("stats keeps unavailable out of included denominator and warns small samples", () => { const report = aggregateStats(stringifyJsonl([row("a", "pass", true), row("b", "unavailable", false, { reason: "live-pending" })]), { format: "jsonl" }); assert.equal(report.denominators.includedN, 1); assert.equal(report.denominators.unavailableN, 1); assert.ok(report.warnings.includes("small_sample")); });
test("invalid rows block aggregation", () => { const report = aggregateStats('{"bad":true}\n', { format: "jsonl" }); assert.equal(report.blocked, true); assert.ok(report.warnings.includes("invalid_rows_block_aggregation")); });
