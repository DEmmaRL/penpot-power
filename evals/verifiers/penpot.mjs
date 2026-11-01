// Penpot task verifiers.
//
// These never execute Plugin API code. They declare which operations a task
// needs and in which form, then judge evidence a live run supplied. A missing or
// wrong-shaped operation yields "unavailable", not "fail": the task was never
// actually attempted under the contract, so scoring it as a failure would
// understate the arm.
import { getTask } from "../task-catalog.mjs";
import { PLUGIN_API_OPERATION_FORMS } from "../manifest.mjs";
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

const SHELL_VERIFIERS = new Set(["task.t10", "task.t11"]);

/** Accepts both the `operations` list and the `methods` map form of a contract. */
function operationEntries(api) {
  const entries = [];
  for (const operation of api?.operations || []) {
    if (typeof operation === "string") {
      entries.push([operation, null]);
    } else if (operation && typeof operation === "object") {
      entries.push([operation.name || operation.operation || operation.path, operation]);
    }
  }
  for (const [name, descriptor] of Object.entries(api?.methods || {})) {
    if (descriptor === true || (descriptor && typeof descriptor === "object")) {
      entries.push([name, descriptor]);
    }
  }
  return entries.filter(([name]) => typeof name === "string");
}

function operationList(api) {
  return [...new Set(operationEntries(api).map(([name]) => name))];
}

function descriptorFor(api, operation) {
  const declared = api?.operationForms?.[operation];
  if (declared != null) return declared;
  return operationEntries(api).find(([name]) => name === operation)?.[1] || null;
}

/**
 * A present-but-wrong-shaped member is treated as incompatible. A string or
 * object where a callable method is expected means the live API does not match
 * the contract, which must not be reported as a passing run.
 */
function isCompatibleDescriptor(operation, descriptor) {
  if (descriptor == null) return true;
  const expected = PLUGIN_API_OPERATION_FORMS[operation] || "method";

  if (typeof descriptor === "string") return descriptor === expected;

  const form = descriptor.form || descriptor.kind || descriptor.type;
  if (form && form !== expected) return false;
  if (expected === "method" && descriptor.callable !== undefined && descriptor.callable !== true) return false;
  return true;
}

export function getPenpotVerifier(taskId, catalog) {
  const task = getTask(taskId, catalog);
  if (SHELL_VERIFIERS.has(task.verifierId)) throw new Error(`${task.id} is a shell verifier`);

  const operations = OPERATIONS[task.verifierId] || ["currentPage"];
  return Object.freeze({
    id: task.verifierId,
    version: task.verifierVersion,
    selector: task.selector,
    assertions: task.assertions,
    effects: task.effects,
    snapshotContract: task.snapshotContract,
    operations,
    operationForms: Object.fromEntries(
      operations.map(operation => [operation, PLUGIN_API_OPERATION_FORMS[operation] || "method"])
    ),
    liveRequired: true,
    statusIfUnavailable: "unavailable"
  });
}

function unavailable(reason, verifier, details = {}) {
  return { status: "unavailable", pass: null, reason, details, verifier };
}

export function verifyPenpotEvidence(taskId, evidence, catalog) {
  const verifier = getPenpotVerifier(taskId, catalog);

  if (!evidence || evidence.status === "unavailable") {
    return unavailable(evidence?.reason || "live-evidence-missing", verifier);
  }

  const api = evidence.api || evidence.pluginApiContract;
  if (api?.status !== "available" && api?.available !== true) {
    return unavailable("plugin-api-contract-unavailable", verifier, {
      requiredOperations: verifier.operations,
      liveRequired: verifier.liveRequired
    });
  }

  const operations = operationList(api);
  const missingOperations = verifier.operations.filter(operation => !operations.includes(operation));
  if (missingOperations.length) {
    return unavailable("plugin-api-operation-missing", verifier, {
      missingOperations,
      liveRequired: verifier.liveRequired
    });
  }

  const incompatibleOperations = verifier.operations.filter(
    operation => !isCompatibleDescriptor(operation, descriptorFor(api, operation))
  );
  if (incompatibleOperations.length) {
    return unavailable("plugin-api-operation-incompatible", verifier, {
      incompatibleOperations,
      expectedForms: verifier.operationForms,
      liveRequired: verifier.liveRequired
    });
  }

  if (evidence.status !== "complete") return unavailable("evidence-incomplete", verifier);

  const selected = evidence.selection || evidence.selectedShape || evidence.selected;
  if (!selected || (verifier.selector?.name && selected.name !== verifier.selector.name)) {
    return { status: "fail", pass: false, reason: "selector-mismatch", verifier };
  }

  if (verifier.snapshotContract?.required) {
    const snapshotCheck = assertSnapshotComplete(evidence.snapshot);
    if (!snapshotCheck.pass) return unavailable("snapshot-not-collected", verifier, snapshotCheck);
  }

  // The task must have touched only what it declared. Any stray mutation,
  // duplicate, or edit outside the target fails the run.
  const effects = evidence.effects;
  const withinContract =
    effects &&
    effects.outsideTarget === false &&
    (effects.unexpected?.length || 0) === 0 &&
    (effects.duplicates || 0) === 0;
  if (!withinContract) {
    return { status: "fail", pass: false, reason: "effects-not-within-contract", verifier };
  }

  const assertionResults = {};
  for (const assertionId of verifier.assertions) {
    const result = runAssertion(assertionId, evidence);
    assertionResults[assertionId] = result;
    if (!result.pass) {
      return {
        status: "fail",
        pass: false,
        reason: result.message,
        details: result.details,
        verifier,
        assertions: assertionResults
      };
    }
  }

  return {
    status: "pass",
    pass: true,
    verifier,
    assertions: assertionResults,
    evidence: { selection: selected, snapshot: evidence.snapshot, effects }
  };
}
