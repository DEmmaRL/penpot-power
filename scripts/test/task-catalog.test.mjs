import { test } from "node:test";
import assert from "node:assert/strict";
import { loadAndValidateCatalog, validateTaskCatalog, TASK_IDS } from "../../evals/task-catalog.mjs";

test("v2 catalog retains all tasks and closed metadata", () => {
  const catalog = loadAndValidateCatalog();
  assert.deepEqual(catalog.tasks.map(task => task.id), TASK_IDS);
  assert.equal(validateTaskCatalog(catalog).valid, true);
  assert.ok(catalog.tasks.every(task => task.verifierId && task.verifierVersion === 2 && task.legacyVerifierHash && !JSON.stringify(task).includes("verify")));
});
