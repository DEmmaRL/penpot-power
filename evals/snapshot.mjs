// Before/after page snapshots. A snapshot is either complete with a
// fingerprint, or explicitly incomplete; there is no implicit middle state.
import { canonicalHash } from "./canonical-json.mjs";
import { validateSnapshot, validateOrThrow } from "./schema.mjs";

export function createSnapshot(input = {}) {
  const snapshot = {
    schemaVersion: 2,
    snapshotId: input.snapshotId || "snapshot-v2",
    complete: Boolean(input.complete),
    pageId: input.pageId || null,
    shapes: input.shapes || [],
    capturedAt: input.capturedAt || null,
    diagnostics: input.diagnostics || []
  };

  if (snapshot.complete) {
    snapshot.fingerprint = canonicalHash({ pageId: snapshot.pageId, shapes: snapshot.shapes });
  }

  validateOrThrow(snapshot, validateSnapshot, "snapshot");
  return snapshot;
}

export function snapshotFingerprint(snapshot) {
  validateOrThrow(snapshot, validateSnapshot, "snapshot");
  return canonicalHash({ pageId: snapshot.pageId, shapes: snapshot.shapes });
}

export function compareSnapshots(before, after) {
  return {
    complete: Boolean(before?.complete && after?.complete),
    changed: canonicalHash(before || {}) !== canonicalHash(after || {}),
    beforeFingerprint: before?.fingerprint || null,
    afterFingerprint: after?.fingerprint || null
  };
}
