import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
const root = join(new URL(".", import.meta.url).pathname, "../..");
test("v2 schedule and harness CLI use stable non-live paths", () => { const output = execFileSync(process.execPath, [join(root, "evals/schedule.mjs"), "--seed=123", "--reps=1", "--tasks=T01,T12", "--arms=direct-mcp,mcp-power", "--format=jsonl"], { cwd: root, encoding: "utf8" }); const rows = output.trim().split("\n").map(JSON.parse); assert.equal(rows.length, 4); assert.ok(rows.every(row => row.scheduleHash)); const verify = execFileSync(process.execPath, [join(root, "scripts/eval-harness.mjs"), "verify", "T01"], { cwd: root, encoding: "utf8" }); assert.match(verify, /live-required/); });
