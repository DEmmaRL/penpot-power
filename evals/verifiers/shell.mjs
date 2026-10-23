import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assertCssSemantic, assertTokenExport } from "./assertions.mjs";

const ARTIFACTS = Object.freeze({
  T10: { id: "T10-tokens", path: "evals/out/T10-tokens.json", kind: "json" },
  T11: { id: "T11-board", path: "evals/out/T11-board.css", kind: "css" }
});
export function artifactForTask(taskId) { const artifact = ARTIFACTS[String(taskId).toUpperCase()]; if (!artifact) throw new Error(`No closed shell artifact for ${taskId}`); return artifact; }
export function verifyShellArtifact(taskId, root) {
  const artifact = artifactForTask(taskId);
  try {
    const content = readFileSync(join(root, artifact.path), "utf8");
    const result = artifact.kind === "json" ? assertTokenExport(JSON.parse(content)) : assertCssSemantic(content, { width: /\\b400(?:px)?\\b/, height: /\\b300(?:px)?\\b/ });
    return { id: artifact.id, taskId: String(taskId).toUpperCase(), status: result.pass ? "pass" : "fail", pass: result.pass, evidence: result };
  } catch (error) { return { id: artifact.id, taskId: String(taskId).toUpperCase(), status: "fail", pass: false, evidence: { message: error.message } }; }
}
export function listShellArtifacts() { return Object.values(ARTIFACTS); }
