import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSchedule } from "../../evals/schedule.mjs";

test("v2 schedules are deterministic and keep local MCP separate", () => {
  const input = { seed: 123, reps: 2, tasks: ["T01", "T12"], arms: ["direct-mcp", "mcp-power", "ai-kit", "ai-kit-power", "local-mcp"] };
  const a = generateSchedule(input); const b = generateSchedule(input);
  assert.deepEqual(a, b);
  assert.ok(a.rows.filter(row => row.arm === "local-mcp").every(row => row.poolingGroup === "local-mcp"));
  assert.ok(a.rows.filter(row => row.arm !== "local-mcp").every(row => row.poolingGroup === "official-mcp"));
});
