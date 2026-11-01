// Regenerates examples/. The committed outputs are asserted byte-for-byte by
// scripts/test/examples-golden.test.mjs, so run this after changing a compiler
// and commit the result alongside the change.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = "examples/penpot-tokens.json";

const TARGETS = [
  { script: "scripts/tokens-to-css.mjs", input: source, output: "examples/tokens.css", flags: [] },
  { script: "scripts/tokens-to-css.mjs", input: source, output: "examples/theme.css", flags: ["--theme"] },
  {
    script: "scripts/tokens-to-css.mjs",
    input: source,
    output: "examples/tailwind.tokens.cjs",
    flags: ["--tailwind"]
  },
  {
    script: "scripts/css-to-tokens.mjs",
    input: "examples/tokens.css",
    output: "examples/roundtrip.dtcg.json",
    flags: ["--dtcg"]
  }
];

for (const target of TARGETS) {
  // The round trip reads examples/tokens.css, so order matters: run sequentially.
  execFileSync(process.execPath, [target.script, target.input, target.output, ...target.flags], {
    cwd: root,
    stdio: "inherit"
  });
}

console.log(`Regenerated ${TARGETS.length} example artifacts.`);
