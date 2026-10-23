import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateTokens } from "./token-validation.mjs";
import { validateTaskCatalog, readTaskCatalog } from "../evals/task-catalog.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const required = ["package.json", "plugin.json", "mcp.json", "evals/tasks.json", "evals/legacy-verifier-map.json", "evals/task-catalog.mjs", "evals/verifiers/assertions.mjs", "evals/verifiers/penpot.mjs", "evals/verifiers/shell.mjs", "evals/stats.mjs", "evals/fixtures/manifest.json", "scripts/eval-harness.mjs", "scripts/smoke-clis.mjs"];
for (const file of required) if (!existsSync(join(root, file))) errors.push(`${file}: missing`);
for (const file of ["package.json", "plugin.json", "mcp.json", "evals/tasks.json", "evals/legacy-verifier-map.json", "evals/fixtures/manifest.json"]) try { JSON.parse(readFileSync(join(root, file), "utf8")); } catch (error) { errors.push(`${file}: invalid JSON (${error.message})`); }
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!/^>=18/.test(packageJson.engines?.node || "")) errors.push("package.json.engines.node: must support Node >=18");
if (Object.keys(packageJson.dependencies || {}).length) errors.push("package.json: runtime dependencies are not allowed");
try { const result = validateTokens(JSON.parse(readFileSync(join(root, "scripts/test/tokens-export.sample.json"), "utf8"))); if (!result.valid) errors.push("tokens-export.sample.json: token contract invalid"); } catch (error) { errors.push(`tokens-export.sample.json: ${error.message}`); }
try { const catalog = readTaskCatalog(); const result = validateTaskCatalog(catalog); errors.push(...result.errors); if (catalog.tasks.some(task => JSON.stringify(task).includes("verify.code"))) errors.push("tasks.json: executable verify.code is forbidden"); } catch (error) { errors.push(`tasks.json: ${error.message}`); }
const docs = ["README.md", "CHANGELOG.md", "evals/README.md", "skills/connection-setup/SKILL.md", "skills/connection-setup/references/troubleshooting.md", "skills/read-inspect/SKILL.md", "skills/create-modify/SKILL.md", "skills/asset-and-token-sync/SKILL.md", "skills/design-to-code/SKILL.md"];
const docText = docs.map(file => readFileSync(join(root, file), "utf8")).join("\n");
for (const claim of ["local-test", "live-required", "not-verified", "live-pending", "https://help.penpot.app/mcp/", "https://github.com/penpot/penpot-ai-kit", "penpot-export"]) if (!docText.includes(claim)) errors.push(`documentation: missing ${claim}`);
if (/```[^]*?@latest[^]*?```/m.test(docText)) errors.push("documentation: executable command contains @latest");
if (/\b(?:is|acts as|serves as)\s+(?:a\s+)?(?:general\s+)?replacement\s+for\s+(?:MCP|AI Kit)/i.test(docText)) errors.push("documentation: unsupported replacement/production claim");
if (errors.length) { for (const error of errors) console.error(error); process.exit(1); }
console.log("Repository contract validation passed.");
