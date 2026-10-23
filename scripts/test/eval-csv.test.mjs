import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseCsvObjects, stringifyCsv } from "../../evals/csv.mjs";
import { readResults } from "../../evals/results.mjs";

test("CSV handles quoted commas, empty fields, and CRLF", () => {
  const rows = parseCsvObjects("task,detail,empty\r\nT01,\"hello, world\",\r\n");
  assert.deepEqual(rows[0], { task: "T01", detail: "hello, world", empty: "" });
  assert.match(stringifyCsv(rows), /\"hello, world\"/);
});

test("legacy A/B/C rows are readable but marked incomplete", () => {
  const result = readResults("task,arm,pass\r\nT01,A,true\r\nT02,B,false\r\n");
  assert.equal(result.incompleteManifest, true);
  assert.equal(result.rows[0].row.status, "pass");
});

test("CSV rejects uneven rows", () => assert.throws(() => parseCsvObjects("a,b\n1\n"), /expected 2/));
