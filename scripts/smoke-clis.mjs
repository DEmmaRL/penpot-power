import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const root = join(new URL(".", import.meta.url).pathname, "..");
function run(script, args, expected = 0) { try { execFileSync(process.execPath, [join(root, script), ...args], { cwd: root, stdio: "pipe" }); if (expected !== 0) throw new Error(`${script} unexpectedly succeeded`); } catch (error) { if (expected === 0) throw error; if (error.status !== expected) throw new Error(`${script} returned ${error.status}; expected ${expected}`); } }
run("scripts/runtime-helpers.mjs", ["--call=healthcheck"]);
run("scripts/runtime-helpers.mjs", ["--call=healthcheck();storage.evil()"], 2);
run("scripts/tokens-to-css.mjs", ["--check", join(root, "scripts/test/tokens-export.sample.json")]);
run("scripts/css-to-tokens.mjs", ["--check", join(root, "scripts/test/tokens-export.sample.json"), "--dtcg"]);
run("scripts/prepare-asset.mjs", ["evals/fixtures/icon.svg", "--json"]);
const schedule = mkdtempSync(join(tmpdir(), "penpot-smoke-"));
const resultPath = join(schedule, "results.jsonl");
writeFileSync(resultPath, JSON.stringify({ schemaVersion: 2, rowContractVersion: 2, attemptId: "smoke-1", taskId: "T01", arm: "direct-mcp", pass: false, status: "unavailable", reason: "live-pending", evidence: {}, diagnostics: ["live-pending"] }) + "\n");
run("evals/schedule.mjs", ["--seed=123", "--reps=1", "--tasks=T01,T12", "--arms=direct-mcp,mcp-power", "--format=jsonl"]);
run("scripts/eval-harness.mjs", ["stats", `--in=${resultPath}`, "--format=json"]);
if (existsSync(schedule)) console.log("CLI smoke validation passed.");
