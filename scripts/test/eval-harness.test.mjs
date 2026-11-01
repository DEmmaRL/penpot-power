import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateFixtureResetCode, getTaskVerifier } from "../eval-harness.mjs";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "../..");

test("generateFixtureResetCode cleans stale EVAL_* shapes and creates EVAL_FIX_Board + EVAL_T12_old", () => {
  const code = generateFixtureResetCode();
  const createdShapes = [];
  let removedCount = 0;

  const staleShape = {
    name: "EVAL_T01",
    remove() {
      removedCount++;
    }
  };

  const mockPenpot = {
    currentPage: { id: "page-1", name: "EvalPage", root: { id: "root", children: [] } },
    createBoard() {
      const board = {
        type: "board",
        children: [],
        resize(w, h) {
          this.width = w;
          this.height = h;
        },
        appendChild(child) {
          this.children.push(child);
        }
      };
      createdShapes.push(board);
      return board;
    },
    createRectangle() {
      const rect = {
        type: "rectangle",
        resize(w, h) {
          this.width = w;
          this.height = h;
        }
      };
      createdShapes.push(rect);
      return rect;
    }
  };

  const mockUtils = {
    findShapes(predicate) {
      return [staleShape, ...createdShapes].filter(predicate);
    },
    setParentXY(shape, x, y) {
      shape.parentX = x;
      shape.parentY = y;
    }
  };

  const result = new Function("penpot", "penpotUtils", code)(mockPenpot, mockUtils);

  assert.equal(result.status, "ready");
  assert.equal(result.removed, 1);
  assert.equal(removedCount, 1);

  const fixBoard = createdShapes.find(s => s.name === "EVAL_FIX_Board");
  assert.ok(fixBoard);
  assert.equal(fixBoard.width, 400);
  assert.equal(fixBoard.height, 300);
  assert.equal(fixBoard.children.length, 3);

  const t12 = createdShapes.find(s => s.name === "EVAL_T12_old");
  assert.ok(t12);
  assert.equal(t12.opacity, 1);
});

test("getTaskVerifier returns task metadata and verifier type for T01..T13", () => {
  const t03 = getTaskVerifier("T03");
  assert.equal(t03.id, "T03");
  assert.equal(t03.category, "create");
  assert.equal(t03.control, false);
  assert.equal(t03.verify.type, "penpot");

  const t12 = getTaskVerifier("t12");
  assert.equal(t12.control, true);

  // T10 and T11 assert against files on disk, so they run without a live canvas.
  assert.equal(getTaskVerifier("T10").verify.type, "shell");
  assert.equal(getTaskVerifier("T11").verify.type, "shell");
});

test("the harness holds no second statistics implementation", () => {
  const harness = readFileSync(join(root, "scripts/eval-harness.mjs"), "utf8");
  for (const removed of ["wilsonInterval", "analyzeEvalCsv", "formatEvalReportMarkdown", "1.959963984540054"]) {
    assert.doesNotMatch(harness, new RegExp(removed), `${removed} must live only in evals/stats.mjs`);
  }
  assert.match(harness, /from "\.\.\/evals\/stats\.mjs"/);
});

test("results parsing accepts only JSONL v2", async () => {
  const { readResults } = await import("../../evals/results.mjs");
  assert.throws(() => readResults("task,arm,pass\nT01,direct-mcp,true\n", "csv"), /Only JSONL v2/);
});

test("the manifest command emits a valid, self-consistent manifest", async () => {
  const { validateAndHashManifest } = await import("../../evals/manifest.mjs");
  const output = execFileSync(
    process.execPath,
    [join(root, "scripts/eval-harness.mjs"), "manifest", "--id=test-run", "--model=test-model"],
    { cwd: root, encoding: "utf8" }
  );

  const manifest = JSON.parse(output);
  assert.equal(manifest.manifestId, "test-run");
  assert.equal(validateAndHashManifest(manifest), manifest.manifestHash, "hash must cover the manifest");
  assert.deepEqual(
    manifest.arms.map(arm => arm.id),
    ["direct-mcp", "mcp-power"]
  );
  assert.equal(manifest.arms[0].provenance.model, "test-model");
  assert.equal(manifest.arms[0].provenance.live, false, "live defaults to false");
  assert.equal(manifest.tasks.length, 13);
});

test("an unknown subcommand reports usage and exits 2", () => {
  assert.throws(
    () => execFileSync(process.execPath, [join(root, "scripts/eval-harness.mjs"), "bogus"], { stdio: "pipe" }),
    error => {
      assert.equal(error.status, 2);
      assert.match(error.stderr.toString(), /Usage:/);
      return true;
    }
  );
});
