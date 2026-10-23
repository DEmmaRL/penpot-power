import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { validateTokens } from "./token-validation.mjs";

const root = join(new URL(".", import.meta.url).pathname, "..");
const required = ["package.json", "plugin.json", "mcp.json", "evals/schema.mjs", "evals/canonical-json.mjs", "evals/redaction.mjs", "evals/arms.mjs", "evals/manifest.mjs", "evals/csv.mjs", "evals/results.mjs", "evals/snapshot.mjs", "evals/fixture-code.mjs", "scripts/token-validation.mjs"];
const errors = [];
for (const file of required) if (!existsSync(join(root, file))) errors.push(`${file}: missing`);
for (const file of ["package.json", "plugin.json", "mcp.json"]) { try { JSON.parse(readFileSync(join(root, file), "utf8")); } catch (error) { errors.push(`${file}: invalid JSON (${error.message})`); } }
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!/^>=18/.test(packageJson.engines?.node || "")) errors.push("package.json.engines.node: must support Node >=18");
if (Object.keys(packageJson.dependencies || {}).length) errors.push("package.json: runtime dependencies are not allowed");
const sample = join(root, "scripts/test/tokens-export.sample.json");
try { const result = validateTokens(JSON.parse(readFileSync(sample, "utf8"))); if (!result.valid) errors.push("tokens-export.sample.json: token contract invalid"); } catch (error) { errors.push(`tokens-export.sample.json: ${error.message}`); }
if (errors.length) { for (const error of errors) console.error(error); process.exit(1); }
console.log("Repository contract validation passed.");
