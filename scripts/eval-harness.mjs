// Evaluation harness CLI.
//
//   setup [--v2 ...]            emit the execute_code fixture reset snippet
//   verify <T01..T13>           run a shell verifier, or emit a Penpot verifier contract
//   stats --in=<results.jsonl>  aggregate attempts into Wilson intervals
//   record [--format=jsonl]     normalize JSONL on stdin, dropping invalid rows
//   migrate --in=<tasks-v1>     hash-checked migration of a v1 task catalog
//
// Statistics live in evals/stats.mjs and result parsing in evals/results.mjs.
// This file is a CLI shell over them and holds no second implementation.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generateFixtureResetCodeV2 } from "../evals/fixture-code.mjs";
import { loadAndValidateCatalog, getTask, migrateLegacyTasks } from "../evals/task-catalog.mjs";
import { verifyShellArtifact } from "../evals/verifiers/shell.mjs";
import { aggregateStats, formatStatsMarkdown } from "../evals/stats.mjs";
import { readResults, stringifyJsonl } from "../evals/results.mjs";
import { createManifest } from "../evals/manifest.mjs";
import { createProvenance } from "../evals/arms.mjs";
import { DEFAULT_ARMS, DEFAULT_REPS, DEFAULT_SEED } from "../evals/schedule.mjs";

export { generateFixtureResetCodeV2 };

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

const SHELL_VERIFIERS = new Set(["task.t10", "task.t11"]);

/**
 * Bootstrap reset. Creates the fixture set from nothing, for the first run on a
 * fresh page when no expected fingerprint exists yet. Once a baseline is
 * recorded, use generateFixtureResetCodeV2, which verifies what it created
 * before persisting fixture metadata.
 */
export function generateFixtureResetCode() {
  return [
    `if (!penpot.currentPage) return { status: "no_page", error: "No Penpot page is focused." };`,
    `const page = penpot.currentPage;`,
    `const stale = penpotUtils.findShapes(s => typeof s.name === "string" && s.name.startsWith("EVAL_"), page.root);`,
    `let removed = 0;`,
    `for (const s of stale) { try { s.remove(); removed++; } catch {} }`,
    `const existingBoards = penpotUtils.findShapes(s => s.type === "board", page.root);`,
    `if (existingBoards.length === 0) { const base = penpot.createBoard(); base.name = "Baseline_Screen"; base.x = 500; base.y = 0; base.resize(375, 812); base.fills = [{ fillColor: "#F8FAFC", fillOpacity: 1 }]; }`,
    `const fixBoard = penpot.createBoard(); fixBoard.name = "EVAL_FIX_Board"; fixBoard.x = 0; fixBoard.y = 0; fixBoard.resize(400, 300); fixBoard.fills = [{ fillColor: "#FFFFFF", fillOpacity: 1 }];`,
    `for (let i = 0; i < 3; i++) { const r = penpot.createRectangle(); r.name = "EVAL_FIX_Rect_" + (i + 1); r.resize(80, 60); r.fills = [{ fillColor: "#FF0000", fillOpacity: 1 }]; fixBoard.appendChild(r); penpotUtils.setParentXY(r, 20 + i * 110, 40); }`,
    `const t12 = penpot.createRectangle(); t12.name = "EVAL_T12_old"; t12.x = 0; t12.y = 360; t12.resize(120, 60); t12.opacity = 1; t12.fills = [{ fillColor: "#3B82F6", fillOpacity: 1 }];`,
    `return { status: "ready", removed, fixtures: ["EVAL_FIX_Board", "EVAL_T12_old"] };`
  ].join("\n");
}

export function getTaskVerifier(taskId) {
  const task = getTask(taskId);
  return {
    id: task.id,
    category: task.category,
    control: Boolean(task.control),
    prompt: task.prompt,
    verify: {
      type: SHELL_VERIFIERS.has(task.verifierId) ? "shell" : "penpot",
      verifierId: task.verifierId,
      version: task.verifierVersion,
      assertions: task.assertions,
      selector: task.selector,
      snapshotContract: task.snapshotContract
    }
  };
}

export function runShellVerifier(taskId) {
  return verifyShellArtifact(taskId, rootDir);
}

function option(name, fallback) {
  const arg = process.argv.slice(2).find(item => item.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
}

function commandSetup() {
  if (!process.argv.includes("--v2")) {
    process.stdout.write(`${generateFixtureResetCode()}\n`);
    return;
  }
  const code = generateFixtureResetCodeV2({
    expectedPageId: option("page-id", "EXPECTED_PAGE_ID"),
    fixtureManifestHash: option("fixture-hash", "EXPECTED_FIXTURE_HASH"),
    recipeVersion: option("recipe", "2"),
    expectedFingerprint: option("fingerprint", "EXPECTED_FINGERPRINT")
  });
  process.stdout.write(`${code}\n`);
}

function commandVerify(taskId) {
  const task = getTaskVerifier(taskId);
  if (task.verify.type === "shell") {
    const result = runShellVerifier(taskId);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode = result.pass ? 0 : 1;
    return;
  }
  // Penpot verifiers need a connected plugin. Emit the contract and mark it
  // unavailable rather than implying a result the harness cannot observe.
  process.stdout.write(
    `${JSON.stringify(
      {
        ...task,
        status: "unavailable",
        reason: "live-required",
        recordFormat: "jsonl-v2",
        verifier: task.verify
      },
      null,
      2
    )}\n`
  );
}

function commandStats(positional) {
  const input = option("in", positional);
  if (!input) throw new Error("stats requires --in=<results-v2.jsonl>");
  const manifestPath = option("manifest", null);
  const manifest = manifestPath ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
  const catalog = loadAndValidateCatalog();
  const categories = Object.fromEntries(catalog.tasks.map(task => [task.id, task.category]));
  const report = aggregateStats(readFileSync(input, "utf8"), { categories, manifest });
  if (manifest) {
    report.manifest = {
      manifestId: manifest.manifestId || "external-manifest",
      schemaVersion: manifest.schemaVersion || null,
      status: manifest.liveStatus || "provided"
    };
  }
  const asJson = option("format", "markdown") === "json";
  process.stdout.write(asJson ? `${JSON.stringify(report, null, 2)}\n` : formatStatsMarkdown(report));
}

function commandRecord() {
  const parsed = readResults(readFileSync(0, "utf8"));
  process.stdout.write(stringifyJsonl(parsed.rows.filter(item => item.valid).map(item => item.row)));
}

/**
 * Emits a validated run manifest so the operator does not hand-write it. Every
 * provenance field defaults to "not-verified"; pass the real values, because
 * rows without complete provenance cannot be paired.
 */
function commandManifest() {
  const catalog = loadAndValidateCatalog();
  const provenanceInput = {
    client: option("client", undefined),
    model: option("model", undefined),
    commit: option("commit", undefined),
    pluginApiContract: option("plugin-api", undefined),
    live: option("live", "false") === "true"
  };
  const defined = Object.fromEntries(Object.entries(provenanceInput).filter(([, v]) => v !== undefined));

  const manifest = createManifest({
    manifestId: option("id", "manifest-v2"),
    arms: DEFAULT_ARMS.map(id => ({ id, provenance: createProvenance(id, defined) })),
    tasks: catalog.tasks.map(task => task.id),
    fixtures: { local: "evals/fixtures/manifest.json", external: option("t09-fixture", "not-supplied") },
    seed: Number(option("seed", String(DEFAULT_SEED))),
    repetitions: Number(option("reps", String(DEFAULT_REPS)))
  });

  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
}

function commandMigrate(positional) {
  const source = JSON.parse(readFileSync(option("in", positional), "utf8"));
  const mapping = JSON.parse(readFileSync(join(rootDir, "evals/legacy-verifier-map.json"), "utf8"));
  process.stdout.write(`${JSON.stringify(migrateLegacyTasks(source, mapping), null, 2)}\n`);
}

const USAGE = [
  "Usage:",
  "  setup [--v2 --page-id=ID --fixture-hash=H --fingerprint=F]",
  "  manifest [--id=ID --client=... --model=... --commit=... --seed=N --reps=N --live=true]",
  "  verify <T01..T13>",
  "  stats --in=<results-v2.jsonl> [--manifest=PATH] [--format=json|markdown]",
  "  record [--format=jsonl]",
  "  migrate --in=<tasks-v1.json>"
].join("\n");

function cli() {
  const [command, positional] = process.argv.slice(2);
  if (command === "setup") return commandSetup();
  if (command === "manifest") return commandManifest();
  if (command === "verify" && positional) return commandVerify(positional);
  if (command === "stats") return commandStats(positional);
  if (command === "record") return commandRecord();
  if (command === "migrate") return commandMigrate(positional);
  throw new Error(USAGE);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    cli();
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
