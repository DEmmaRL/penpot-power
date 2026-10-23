import { getTask } from "../task-catalog.mjs";
import { assertSnapshotComplete, runAssertion } from "./assertions.mjs";

const OPERATIONS = Object.freeze({
  "task.t01": ["currentPage", "penpotUtils.findShapes", "penpot.createText"],
  "task.t02": ["currentPage", "penpot.library.local.colors", "penpot.createText"],
  "task.t03": ["currentPage", "penpot.createBoard", "penpot.createRectangle"],
  "task.t04": ["currentPage", "penpot.createText"],
  "task.t05": ["currentPage", "penpotUtils.findShapes"],
  "task.t06": ["currentPage", "penpot.createBoard"],
  "task.t07": ["currentPage", "penpot.createShapeFromSvg"],
  "task.t08": ["currentPage", "penpotUtils.importImage"],
  "task.t09": ["currentPage", "penpot.uploadMediaUrl"],
  "task.t12": ["currentPage", "penpotUtils.findShapes"],
  "task.t13": ["currentPage", "penpot.createEllipse"]
});

function operationList(api) {
  if (Array.isArray(api?.operations)) return api.operations;
  if (api?.methods && typeof api.methods === "object") return Object.entries(api.methods).filter(([, present]) => present === true).map(([name]) => name);
  return [];
}

export function getPenpotVerifier(taskId, catalog) {
  const task = getTask(taskId, catalog);
  if (task.verifierId === "task.t10" || task.verifierId === "task.t11") throw new Error(`${task.id} is a shell verifier`);
  return Object.freeze({ id: task.verifierId, version: task.verifierVersion, selector: task.selector, assertions: task.assertions, effects: task.effects, snapshotContract: task.snapshotContract, operations: OPERATIONS[task.verifierId] || ["currentPage"], liveRequired: true, statusIfUnavailable: "unavailable" });
}

function unavailable(reason, verifier, details = {}) { return { status: "unavailable", pass: null, reason, details, verifier }; }

export function verifyPenpotEvidence(taskId, evidence, catalog) {
  const verifier = getPenpotVerifier(taskId, catalog);
  if (!evidence || evidence.status === "unavailable") return unavailable(evidence?.reason || "live-evidence-missing", verifier);

  const api = evidence.api || evidence.pluginApiContract;
  if (api?.status !== "available" && api?.available !== true) return unavailable("plugin-api-contract-unavailable", verifier, { requiredOperations: verifier.operations });
  const operations = operationList(api);
  const missingOperations = verifier.operations.filter(operation => !operations.includes(operation));
  if (missingOperations.length) return unavailable("plugin-api-operation-missing", verifier, { missingOperations });
  if (evidence.status !== "complete") return unavailable("evidence-incomplete", verifier);

  const selected = evidence.selection || evidence.selectedShape || evidence.selected;
  if (!selected || (verifier.selector?.name && selected.name !== verifier.selector.name)) return { status: "fail", pass: false, reason: "selector-mismatch", verifier };
  if (verifier.snapshotContract?.required) {
    const snapshotCheck = assertSnapshotComplete(evidence.snapshot);
    if (!snapshotCheck.pass) return unavailable("snapshot-not-collected", verifier, snapshotCheck);
  }
  const effects = evidence.effects;
  if (!effects || effects.outsideTarget !== false || (effects.unexpected?.length || 0) !== 0 || (effects.duplicates || 0) !== 0) return { status: "fail", pass: false, reason: "effects-not-within-contract", verifier };

  const assertionResults = {};
  for (const assertionId of verifier.assertions) {
    const result = runAssertion(assertionId, evidence);
    assertionResults[assertionId] = result;
    if (!result.pass) return { status: "fail", pass: false, reason: result.message, details: result.details, verifier, assertions: assertionResults };
  }
  return { status: "pass", pass: true, verifier, assertions: assertionResults, evidence: { selection: selected, snapshot: evidence.snapshot, effects } };
}
