// Golden-file tests for examples/.
//
// The committed outputs are the contract: regenerating them must reproduce the
// exact bytes. This is the regression test behind the "deterministic compiler"
// claim, and it keeps the published example from drifting from the code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const source = join(root, "examples/penpot-tokens.json");

function generate(args) {
  const outDir = mkdtempSync(join(tmpdir(), "penpot-examples-"));
  const output = join(outDir, "out");
  execFileSync(process.execPath, [join(root, args.script), args.input ?? source, output, ...(args.flags ?? [])], {
    cwd: root,
    stdio: "pipe"
  });
  return readFileSync(output, "utf8");
}

const GOLDEN = [
  { file: "examples/tokens.css", script: "scripts/tokens-to-css.mjs", flags: [] },
  { file: "examples/theme.css", script: "scripts/tokens-to-css.mjs", flags: ["--theme"] },
  { file: "examples/tailwind.tokens.cjs", script: "scripts/tokens-to-css.mjs", flags: ["--tailwind"] },
  {
    file: "examples/roundtrip.dtcg.json",
    script: "scripts/css-to-tokens.mjs",
    input: join(root, "examples/tokens.css"),
    flags: ["--dtcg"]
  }
];

for (const golden of GOLDEN) {
  test(`${golden.file} matches freshly generated output`, () => {
    const committed = readFileSync(join(root, golden.file), "utf8");
    assert.equal(generate(golden), committed, `${golden.file} is stale; regenerate it`);
  });
}

test("generation is deterministic across repeated runs", () => {
  const first = generate(GOLDEN[0]);
  const second = generate(GOLDEN[0]);
  assert.equal(first, second);
});

test("the example source passes --check", () => {
  const output = execFileSync(process.execPath, [join(root, "scripts/tokens-to-css.mjs"), "--check", source], {
    cwd: root,
    encoding: "utf8"
  });
  assert.match(output, /valid/);
});

test("the example demonstrates the documented compiler behavior", () => {
  const css = readFileSync(join(root, "examples/tokens.css"), "utf8");
  const theme = readFileSync(join(root, "examples/theme.css"), "utf8");

  // An alias stays a reference in CSS rather than being flattened.
  assert.match(css, /--color-brand-hover: var\(--color-brand-primary\);/);

  // Tailwind v4 namespaces differ from the plain CSS property names.
  assert.match(css, /--font-size-body: 16px;/);
  assert.match(theme, /--text-body: 16px;/);
  assert.match(css, /--font-family-body: "Atkinson Hyperlegible";/);
  assert.match(theme, /--font-body: "Atkinson Hyperlegible";/);

  // A leaf with a sibling branch drops its ".base" segment.
  assert.match(css, /--color-surface: #FFFFFF;/);
  assert.match(css, /--color-surface-subtle: #F8FAFC;/);

  // Properties are sorted, so a token change yields a minimal diff.
  const properties = [...css.matchAll(/^ {2}(--[\w-]+):/gm)].map(match => match[1]);
  assert.deepEqual(properties, [...properties].sort(), "custom properties must be sorted");
});

test("the round trip restores the collapsed leaf and records the rename", () => {
  const roundtrip = JSON.parse(readFileSync(join(root, "examples/roundtrip.dtcg.json"), "utf8"));
  assert.equal(roundtrip.color.surface.base.$value, "#FFFFFF");
  assert.equal(roundtrip.color.surface.base.$extensions["app.penpot"].originalName, "color.surface");
  assert.equal(roundtrip.color.brand.hover.$value, "{color.brand.primary}");
});

test("the Tailwind v3 example loads as CommonJS with aliases resolved", () => {
  const config = createRequire(import.meta.url)(join(root, "examples/tailwind.tokens.cjs"));
  const colors = config.theme.extend.colors;
  assert.equal(colors["brand-primary"], "#2563EB");
  assert.equal(colors["brand-hover"], "#2563EB", "a config value cannot hold a var() reference");
  assert.equal(config.theme.extend.fontFamily.body[0], "Atkinson Hyperlegible");
  assert.equal(config.theme.extend.opacity, undefined, "number tokens have no Tailwind v3 form");
});
