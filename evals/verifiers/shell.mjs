// Shell verifiers: the two tasks whose evidence is a file on disk, so they run
// without a live canvas. Paths are a closed set; a task cannot name its own.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assertCssSemantic, assertTokenExport } from "./assertions.mjs";

const ARTIFACTS = Object.freeze({
  T10: { id: "T10-tokens", path: "evals/out/T10-tokens.json", kind: "json" },
  T11: { id: "T11-board", path: "evals/out/T11-board.css", kind: "css" }
});

// EVAL_FIX_Board is 400x300, so T11's CSS must report those dimensions.
const BOARD_CSS = { width: /\b400(?:px)?\b/, height: /\b300(?:px)?\b/ };

export function artifactForTask(taskId) {
  const artifact = ARTIFACTS[String(taskId).toUpperCase()];
  if (!artifact) throw new Error(`No closed shell artifact for ${taskId}`);
  return artifact;
}

export function verifyShellArtifact(taskId, root) {
  const artifact = artifactForTask(taskId);
  const id = String(taskId).toUpperCase();

  try {
    const content = readFileSync(join(root, artifact.path), "utf8");
    const result =
      artifact.kind === "json"
        ? assertTokenExport(JSON.parse(content))
        : assertCssSemantic(content, BOARD_CSS);
    return {
      id: artifact.id,
      taskId: id,
      status: result.pass ? "pass" : "fail",
      pass: result.pass,
      evidence: result
    };
  } catch (error) {
    // A missing or unparseable artifact is a failure: the task was attempted and
    // did not produce the output it was asked for.
    return {
      id: artifact.id,
      taskId: id,
      status: "fail",
      pass: false,
      evidence: { message: error.message }
    };
  }
}

export function listShellArtifacts() {
  return Object.values(ARTIFACTS);
}
