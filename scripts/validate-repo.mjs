import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateTokens } from "./token-validation.mjs";
import { validateMcpConfig } from "./mcp-config.mjs";
import { validateTaskCatalog, readTaskCatalog } from "../evals/task-catalog.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

const REQUIRED_FILES = [
  "package.json",
  "plugin.json",
  "mcp.json",
  "evals/tasks.json",
  "evals/legacy-verifier-map.json",
  "evals/task-catalog.mjs",
  "evals/verifiers/assertions.mjs",
  "evals/verifiers/penpot.mjs",
  "evals/verifiers/shell.mjs",
  "evals/stats.mjs",
  "evals/fixtures/manifest.json",
  "scripts/eval-harness.mjs",
  "scripts/smoke-clis.mjs",
  "examples/penpot-tokens.json",
  "examples/tokens.css",
  "examples/theme.css",
  "examples/tailwind.tokens.cjs",
  "examples/roundtrip.dtcg.json"
];

const JSON_FILES = [
  "package.json",
  "plugin.json",
  "mcp.json",
  "evals/tasks.json",
  "evals/legacy-verifier-map.json",
  "evals/fixtures/manifest.json"
];

const DOCS = [
  "README.md",
  "CHANGELOG.md",
  "evals/README.md",
  "evals/RUNBOOK.md",
  "evals/LIVE-CHECKS.md",
  "examples/README.md",
  "skills/connection-setup/SKILL.md",
  "skills/connection-setup/references/troubleshooting.md",
  "skills/read-inspect/SKILL.md",
  "skills/read-inspect/references/inspection-recipes.md",
  "skills/create-modify/SKILL.md",
  "skills/create-modify/references/design-defaults.md",
  "skills/create-modify/references/plugin-api-rules.md",
  "skills/asset-and-token-sync/SKILL.md",
  "skills/asset-and-token-sync/references/asset-recipes.md",
  "skills/design-to-code/SKILL.md",
  "skills/design-to-code/references/extraction-recipes.md"
];

// Evidence vocabulary that keeps the docs from overclaiming, plus the upstream
// projects the docs must keep pointing at instead of positioning against.
const REQUIRED_CLAIMS = [
  "local-test",
  "live-required",
  "not-verified",
  "live-pending",
  "https://help.penpot.app/mcp/",
  "https://github.com/penpot/penpot-ai-kit",
  "penpot-export"
];

for (const file of REQUIRED_FILES) {
  if (!existsSync(join(root, file))) errors.push(`${file}: missing`);
}

for (const file of JSON_FILES) {
  try {
    JSON.parse(readFileSync(join(root, file), "utf8"));
  } catch (error) {
    errors.push(`${file}: invalid JSON (${error.message})`);
  }
}

const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!/^>=18/.test(packageJson.engines?.node || "")) {
  errors.push("package.json.engines.node: must support Node >=18");
}
if (Object.keys(packageJson.dependencies || {}).length) {
  errors.push("package.json: runtime dependencies are not allowed");
}

// plugin.json is what the Powers panel installs, so it must not drift from package.json.
const pluginJson = JSON.parse(readFileSync(join(root, "plugin.json"), "utf8"));
if (pluginJson.version !== packageJson.version) {
  errors.push(
    `plugin.json.version (${pluginJson.version}) must match package.json.version (${packageJson.version})`
  );
}

// Kiro skips every MCP server whose entry breaks the Agent Plugins rules, so a bad
// mcp.json removes the connection without failing anything else.
try {
  const mcp = validateMcpConfig(JSON.parse(readFileSync(join(root, "mcp.json"), "utf8")));
  for (const message of mcp.errors) errors.push(`mcp.json: ${message}`);
} catch (error) {
  errors.push(`mcp.json: ${error.message}`);
}
// mcp.json must target the same Agent Plugins version as the manifest.
const mcpSchema = JSON.parse(readFileSync(join(root, "mcp.json"), "utf8")).$schema;
if (pluginJson.$schema && mcpSchema) {
  const version = value => String(value).match(/schemas\/([^/]+)\//)?.[1];
  if (version(pluginJson.$schema) !== version(mcpSchema)) {
    errors.push(`mcp.json: $schema version (${version(mcpSchema)}) must match plugin.json (${version(pluginJson.$schema)})`);
  }
}

try {
  const sample = JSON.parse(readFileSync(join(root, "scripts/test/tokens-export.sample.json"), "utf8"));
  if (!validateTokens(sample).valid) errors.push("tokens-export.sample.json: token contract invalid");
} catch (error) {
  errors.push(`tokens-export.sample.json: ${error.message}`);
}

try {
  const catalog = readTaskCatalog();
  errors.push(...validateTaskCatalog(catalog).errors);
  if (catalog.tasks.some(task => JSON.stringify(task).includes("verify.code"))) {
    errors.push("tasks.json: executable verify.code is forbidden");
  }
} catch (error) {
  errors.push(`tasks.json: ${error.message}`);
}

for (const doc of DOCS) {
  if (!existsSync(join(root, doc))) errors.push(`${doc}: missing`);
}

const docText = DOCS.filter(doc => existsSync(join(root, doc)))
  .map(doc => readFileSync(join(root, doc), "utf8"))
  .join("\n");

for (const claim of REQUIRED_CLAIMS) {
  if (!docText.includes(claim)) errors.push(`documentation: missing ${claim}`);
}
if (/```[^]*?@latest[^]*?```/m.test(docText)) {
  errors.push("documentation: executable command contains @latest");
}
if (/\b(?:is|acts as|serves as)\s+(?:a\s+)?(?:general\s+)?replacement\s+for\s+(?:MCP|AI Kit)/i.test(docText)) {
  errors.push("documentation: unsupported replacement/production claim");
}

// Line-length gate. The statistics and schema modules were previously written as
// single 300-700 character lines, which parse fine but cannot be reviewed in a
// diff. Lines that are an embedded generated-source string (they start with a
// backtick) are exempt, because splitting them would change the emitted code.
const MAX_LINE_LENGTH = 160;
const SOURCE_DIRS = ["scripts", "evals"];

function sourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) files.push(...sourceFiles(relative));
    else if (entry.name.endsWith(".mjs")) files.push(relative);
  }
  return files;
}

for (const dir of SOURCE_DIRS) {
  for (const file of sourceFiles(dir)) {
    // Split on CRLF too, so a checkout that converted line endings does not add a
    // carriage return to every line and push 160-character lines over the limit.
    const lines = readFileSync(join(root, file), "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      if (line.length <= MAX_LINE_LENGTH) return;
      if (line.trimStart().startsWith("`")) return;
      errors.push(`${file}:${index + 1}: line is ${line.length} characters (max ${MAX_LINE_LENGTH})`);
    });
  }
}

// Relative markdown links must resolve on disk. A skill that points at a missing
// reference silently loses the content the skill depends on.
const LINK_PATTERN = /\[[^\]]*\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g;
for (const doc of DOCS) {
  const docPath = join(root, doc);
  if (!existsSync(docPath)) continue;
  const text = readFileSync(docPath, "utf8");
  for (const [, target] of text.matchAll(LINK_PATTERN)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) continue;
    const resolved = resolve(dirname(docPath), target);
    if (!existsSync(resolved)) errors.push(`${doc}: broken relative link ${target}`);
  }
}

if (errors.length) {
  for (const error of errors) console.error(error);
  process.exit(1);
}
console.log("Repository contract validation passed.");
