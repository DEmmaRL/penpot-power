import { test } from "node:test";
import assert from "node:assert/strict";
import { createSnapshot, compareSnapshots } from "../../evals/snapshot.mjs";
test("snapshots require complete evidence before claiming a fingerprint", () => { const before = createSnapshot({ snapshotId: "before", pageId: "p", shapes: [{ id: "a" }], complete: true }); const after = createSnapshot({ snapshotId: "after", pageId: "p", shapes: [{ id: "b" }], complete: true }); const comparison = compareSnapshots(before, after); assert.equal(comparison.complete, true); assert.equal(comparison.changed, true); assert.ok(createSnapshot({ complete: true, pageId: "p" }).fingerprint); });
