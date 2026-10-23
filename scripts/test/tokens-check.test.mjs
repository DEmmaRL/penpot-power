import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = process.cwd();
const sample = join(root, "scripts/test/tokens-export.sample.json");
function run(script, args) { return execFileSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8", stdio: "pipe" }); }

test("--check validates without creating output", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokens-check-"));
  const output = join(dir, "unexpected.css");
  run("scripts/tokens-to-css.mjs", ["--check", sample, output]);
  assert.equal(existsSync(output), false);
});

test("--check rejects alias cycles with a stable semantic exit code", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokens-invalid-"));
  const input = join(dir, "cycle.json");
  writeFileSync(input, JSON.stringify({ a: { $value: "{b}", $type: "color" }, b: { $value: "{a}", $type: "color" } }));
  assert.throws(() => run("scripts/tokens-to-css.mjs", ["--check", input]), error => error.status === 4);
});
