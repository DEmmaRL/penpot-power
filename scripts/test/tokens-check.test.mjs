import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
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

test("duplicate names and leaf/branch collisions inside a set are rejected", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokens-collision-"));
  const input = join(dir, "collision.json");
  writeFileSync(
    input,
    JSON.stringify({
      sets: [
        {
          name: "Dup Set",
          active: true,
          tokensByType: [
            {
              type: "color",
              tokens: [
                { name: "color.primary", value: "#0066FF" },
                { name: "color.primary", value: "#FF0000" },
                { name: "color.primary.hover", value: "#0044CC" }
              ]
            }
          ]
        }
      ]
    })
  );

  assert.throws(
    () => run("scripts/tokens-to-css.mjs", ["--check", input]),
    error => {
      assert.equal(error.status, 5, "collisions use the collision exit code");
      assert.match(error.stderr.toString(), /duplicate token name/);
      assert.match(error.stderr.toString(), /leaf\/branch collision/);
      return true;
    }
  );
});

test("a single set with distinct names still validates", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokens-ok-"));
  const input = join(dir, "ok.json");
  writeFileSync(
    input,
    JSON.stringify({
      sets: [
        {
          name: "Set",
          active: true,
          tokensByType: [
            {
              type: "color",
              tokens: [
                { name: "color.primary", value: "#0066FF" },
                { name: "color.secondary", value: "#FF0000" }
              ]
            }
          ]
        }
      ]
    })
  );
  assert.match(run("scripts/tokens-to-css.mjs", ["--check", input]), /valid/);
});

test("duplicate names across different sets remain allowed as overrides", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokens-override-"));
  const input = join(dir, "override.json");
  const colorSet = name => ({
    name,
    active: true,
    tokensByType: [{ type: "color", tokens: [{ name: "color.primary", value: "#0066FF" }] }]
  });
  writeFileSync(input, JSON.stringify({ sets: [colorSet("Base"), colorSet("Theme")] }));
  assert.match(run("scripts/tokens-to-css.mjs", ["--check", input]), /valid/);
});
