import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "../..");

test("repository validator passes required v2 documentation and contracts", () => {
  const output = execFileSync(process.execPath, [join(root, "scripts/validate-repo.mjs")], {
    cwd: root,
    encoding: "utf8"
  });
  assert.match(output, /passed/);
});
