import { getTask } from "../task-catalog.mjs";

export function getPenpotVerifier(taskId, catalog) {
  const task = getTask(taskId, catalog);
  if (task.verifierId === "task.t10" || task.verifierId === "task.t11") throw new Error(`${task.id} is a shell verifier`);
  return Object.freeze({ id: task.verifierId, version: task.verifierVersion, selector: task.selector, assertions: task.assertions, effects: task.effects, snapshotContract: task.snapshotContract, liveRequired: true, statusIfUnavailable: "unavailable" });
}

export function verifyPenpotEvidence(taskId, evidence, catalog) {
  const verifier = getPenpotVerifier(taskId, catalog);
  if (!evidence || evidence.status === "unavailable") return { status: "unavailable", pass: false, reason: evidence?.reason || "live-evidence-missing", verifier };
  return { status: evidence.pass === true ? "pass" : "fail", pass: evidence.pass === true, evidence, verifier };
}
