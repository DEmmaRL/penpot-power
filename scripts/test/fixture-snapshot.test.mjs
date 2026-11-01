import { test } from "node:test";
import assert from "node:assert/strict";
import { createSnapshot, compareSnapshots } from "../../evals/snapshot.mjs";

test("snapshots require complete evidence before claiming a fingerprint", () => {
  const before = createSnapshot({ snapshotId: "before", pageId: "p", shapes: [{ id: "a" }], complete: true });
  const after = createSnapshot({ snapshotId: "after", pageId: "p", shapes: [{ id: "b" }], complete: true });

  const comparison = compareSnapshots(before, after);
  assert.equal(comparison.complete, true);
  assert.equal(comparison.changed, true);
  assert.ok(createSnapshot({ complete: true, pageId: "p" }).fingerprint);
});

test("an incomplete snapshot carries no fingerprint and is not a complete comparison", () => {
  const incomplete = createSnapshot({ snapshotId: "partial", pageId: "p", complete: false });
  assert.equal(incomplete.fingerprint, undefined);

  const complete = createSnapshot({ snapshotId: "full", pageId: "p", shapes: [], complete: true });
  assert.equal(compareSnapshots(incomplete, complete).complete, false);
});
