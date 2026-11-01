// Local-only CLI smoke checks: every command runs offline, with no credentials
// and no Penpot connection. Exit codes are asserted, not just success.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function run(script, args, expected = 0) {
  try {
    execFileSync(process.execPath, [join(root, script), ...args], { cwd: root, stdio: "pipe" });
    if (expected !== 0) throw new Error(`${script} unexpectedly succeeded; expected exit ${expected}`);
  } catch (error) {
    if (expected === 0) throw error;
    if (error.status !== expected) {
      throw new Error(`${script} returned ${error.status}; expected ${expected}`);
    }
  }
}

const sample = join(root, "scripts/test/tokens-export.sample.json");

run("scripts/runtime-helpers.mjs", ["--call=healthcheck"]);
run("scripts/runtime-helpers.mjs", ["--call=healthcheck();storage.evil()"], 2);
run("scripts/tokens-to-css.mjs", ["--check", sample]);
run("scripts/tokens-to-css.mjs", ["--check", join(root, "missing.json")], 3);
run("scripts/css-to-tokens.mjs", ["--check", sample, "--dtcg"]);
run("scripts/css-to-tokens.mjs", ["--check", join(root, "missing.css"), "--dtcg"], 3);
run("scripts/prepare-asset.mjs", ["evals/fixtures/icon.svg", "--json"]);

const workDir = mkdtempSync(join(tmpdir(), "penpot-smoke-"));
const resultPath = join(workDir, "results.jsonl");
const smokeRow = {
  schemaVersion: 2,
  rowContractVersion: 2,
  attemptId: "smoke-1",
  taskId: "T01",
  arm: "direct-mcp",
  pass: false,
  status: "unavailable",
  reason: "live-pending",
  evidence: {},
  diagnostics: ["live-pending"]
};
writeFileSync(resultPath, `${JSON.stringify(smokeRow)}\n`);

run("evals/schedule.mjs", [
  "--seed=123",
  "--reps=1",
  "--tasks=T01,T12",
  "--arms=direct-mcp,mcp-power",
  "--format=jsonl"
]);
run("scripts/eval-harness.mjs", ["stats", `--in=${resultPath}`, "--format=json"]);

if (existsSync(workDir)) console.log("CLI smoke validation passed.");
