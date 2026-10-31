import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "../..");

function runCli(script, args) {
  try {
    const stdout = execFileSync(process.execPath, [join(root, script), ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe"
    });
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    return {
      status: error.status,
      stdout: error.stdout?.toString() ?? "",
      stderr: error.stderr?.toString() ?? ""
    };
  }
}

test("v2 schedule and harness CLI use stable non-live paths", () => {
  const output = execFileSync(
    process.execPath,
    [
      join(root, "evals/schedule.mjs"),
      "--seed=123",
      "--reps=1",
      "--tasks=T01,T12",
      "--arms=direct-mcp,mcp-power",
      "--format=jsonl"
    ],
    { cwd: root, encoding: "utf8" }
  );
  const rows = output.trim().split("\n").map(JSON.parse);
  assert.equal(rows.length, 4);
  assert.ok(rows.every(row => row.scheduleHash));

  const verify = execFileSync(process.execPath, [join(root, "scripts/eval-harness.mjs"), "verify", "T01"], {
    cwd: root,
    encoding: "utf8"
  });
  assert.match(verify, /live-required/);
});

test("css-to-tokens reports a missing input as an input error, not a crash", () => {
  const result = runCli("scripts/css-to-tokens.mjs", [
    "--check",
    join(root, "does-not-exist.css"),
    "--dtcg"
  ]);
  assert.equal(result.status, 3, "a missing input file must exit with the input code");
  assert.doesNotMatch(result.stderr, /at .*readFileSync|node:fs/, "must not leak a Node stack trace");
  assert.match(result.stderr, /ENOENT|no such file/i);
});

test("css-to-tokens keeps its documented exit codes stable", () => {
  assert.equal(runCli("scripts/css-to-tokens.mjs", []).status, 2, "no input is a usage error");
  assert.equal(
    runCli("scripts/css-to-tokens.mjs", ["--bogus-flag", "x.css"]).status,
    2,
    "an unknown flag is a usage error"
  );
  assert.equal(
    runCli("scripts/css-to-tokens.mjs", [
      "--check",
      join(root, "scripts/test/tokens-export.sample.json"),
      "--dtcg"
    ]).status,
    0,
    "a valid token export passes --check"
  );
});

test("tokens-to-css reports a missing input as an input error, not a crash", () => {
  const result = runCli("scripts/tokens-to-css.mjs", ["--check", join(root, "does-not-exist.json")]);
  assert.equal(result.status, 3, "a missing input file must exit with the input code");
  assert.doesNotMatch(result.stderr, /at .*readFileSync|node:fs/, "must not leak a Node stack trace");
});
