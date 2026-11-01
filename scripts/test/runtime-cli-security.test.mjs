import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { getRuntimeHelpersBootstrapCode } from "../runtime-helpers.mjs";

test("runtime helper accepts only the five exact calls", () => {
  assert.match(getRuntimeHelpersBootstrapCode("healthcheck()"), /storage\.helpers\.healthcheck\(\)/);
  assert.throws(() => getRuntimeHelpersBootstrapCode("healthcheck();storage.evil()"), /Unsupported/);
});

test("runtime CLI injection exits with usage code 2", () => {
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        ["scripts/runtime-helpers.mjs", "--call=healthcheck();storage.evil()"],
        { stdio: "pipe" }
      ),
    error => error.status === 2
  );
});
