import { test } from "node:test";
import assert from "node:assert/strict";
import { loadAndValidateCatalog, validateTaskCatalog, TASK_IDS } from "../../evals/task-catalog.mjs";

test("v2 catalog retains all tasks and closed metadata", () => {
  const catalog = loadAndValidateCatalog();
  assert.deepEqual(
    catalog.tasks.map(task => task.id),
    TASK_IDS
  );
  assert.equal(validateTaskCatalog(catalog).valid, true);

  for (const task of catalog.tasks) {
    assert.ok(task.verifierId, `${task.id} needs a verifier id`);
    assert.equal(task.verifierVersion, 2);
    assert.ok(task.legacyVerifierHash, `${task.id} needs a v1 provenance hash`);
    assert.doesNotMatch(JSON.stringify(task), /verify/, `${task.id} must carry no executable verifier`);
  }
});
