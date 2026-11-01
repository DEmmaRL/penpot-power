import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSchedule, DEFAULT_ARMS, DEFAULT_REPS } from "../../evals/schedule.mjs";

test("v2 schedules are byte-identical for identical inputs", () => {
  const input = { seed: 123, reps: 2, tasks: ["T01", "T12"], arms: ["direct-mcp", "mcp-power"] };
  const a = generateSchedule(input);
  const b = generateSchedule(input);
  assert.deepEqual(a, b);
  assert.equal(a.scheduleHash, b.scheduleHash);
  assert.equal(a.rows.length, 2 * 2 * 2, "tasks x arms x reps");
});

test("a different seed produces a different order", () => {
  const base = { reps: 2, tasks: ["T01", "T12"], arms: ["direct-mcp", "mcp-power"] };
  const a = generateSchedule({ ...base, seed: 123 });
  const b = generateSchedule({ ...base, seed: 124 });
  assert.notEqual(a.scheduleHash, b.scheduleHash);
});

test("every scheduled arm carries its registered pooling group", () => {
  const schedule = generateSchedule({ seed: 7, reps: 1, tasks: ["T01"] });
  assert.deepEqual(schedule.arms, [...DEFAULT_ARMS].sort());
  assert.ok(schedule.rows.every(row => row.poolingGroup === "official-mcp"));
  assert.ok(schedule.rows.every(row => row.provenance.live === false));
});

test("defaults are the two-arm comparison at three repetitions", () => {
  assert.deepEqual(DEFAULT_ARMS, ["direct-mcp", "mcp-power"]);
  assert.equal(DEFAULT_REPS, 3);
});

test("unknown arms and tasks are rejected rather than scheduled", () => {
  assert.throws(() => generateSchedule({ tasks: ["T01"], arms: ["ai-kit"] }), /Unknown arm/);
  assert.throws(() => generateSchedule({ tasks: ["T01"], arms: ["local-mcp"] }), /Unknown arm/);
  assert.throws(() => generateSchedule({ tasks: ["T99"] }), /Unknown task/);
  assert.throws(() => generateSchedule({ reps: 0 }), /positive integers/);
});
