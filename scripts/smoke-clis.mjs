import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, existsSync } from "node:fs";

const root = join(new URL(".", import.meta.url).pathname, "..");
const run = (script, args, expected = 0) => { try { execFileSync(process.execPath, [join(root, script), ...args], { cwd: root, stdio: "pipe" }); if (expected !== 0) throw new Error(`${script} unexpectedly succeeded`); } catch (error) { if (expected === 0) throw error; if (error.status !== expected) throw new Error(`${script} returned ${error.status}; expected ${expected}`); } };
run("scripts/runtime-helpers.mjs", ["--call=healthcheck"]);
run("scripts/runtime-helpers.mjs", ["--call=healthcheck();storage.evil()"], 2);
const sample = join(root, "scripts/test/tokens-export.sample.json");
run("scripts/tokens-to-css.mjs", ["--check", sample]);
run("scripts/css-to-tokens.mjs", ["--check", sample, "--dtcg"]);
run("scripts/prepare-asset.mjs", ["evals/fixtures/icon.svg", "--json"]);
const temporary = mkdtempSync(join(tmpdir(), "penpot-smoke-"));
if (existsSync(temporary)) console.log("CLI smoke validation passed.");
