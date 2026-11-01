import { test } from "node:test";
import assert from "node:assert/strict";
import { generateFixtureResetCodeV2 } from "../../evals/fixture-code.mjs";
import { generateFixtureResetCode } from "../eval-harness.mjs";

function fixtureFingerprint() {
  const rectangle = index => ({
    name: `EVAL_FIX_Rect_${index}`,
    type: "rectangle",
    x: 0,
    y: 0,
    width: 80,
    height: 60,
    opacity: null,
    fills: [{ fillColor: "#FF0000", fillOpacity: 1 }],
    children: []
  });
  const board = {
    name: "EVAL_FIX_Board",
    type: "board",
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    opacity: null,
    fills: [{ fillColor: "#FFFFFF", fillOpacity: 1 }],
    children: [rectangle(1), rectangle(2), rectangle(3)]
  };
  return JSON.stringify({ pageId: "p", shapes: [board, ...board.children].sort((a, b) => String(a.name).localeCompare(String(b.name))) });
}

function executeReset(code, { broken = false } = {}) {
  const root = { children: [] };
  const page = { id: "p", name: "Page", root };
  const shape = type => ({
    name: null,
    type,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    opacity: null,
    fills: [],
    children: [],
    resize(width, height) { this.width = width; this.height = height; },
    appendChild(child) { if (!(broken && child.name === "EVAL_FIX_Rect_2")) this.children.push(child); }
  });
  const penpot = {
    currentPage: page,
    createBoard() { const board = shape("board"); root.children.push(board); return board; },
    createRectangle() { return shape("rectangle"); }
  };
  const penpotUtils = {
    findShapes(predicate, currentRoot) {
      const found = [];
      const visit = current => { for (const child of current.children || []) { if (predicate(child)) found.push(child); visit(child); } };
      visit(currentRoot);
      return found;
    }
  };
  const state = {};
  const writes = [];
  const storage = new Proxy(state, { set(target, key, value) { writes.push([key, value]); target[key] = value; return true; } });
  const result = Function("penpot", "penpotUtils", "storage", code)(penpot, penpotUtils, storage);
  return { result, state, writes };
}

test("V2 fixture reset requires page, recipe, manifest hash, and fingerprint", () => {
  assert.throws(() => generateFixtureResetCodeV2({}), /expectedPageId/);
  const code = generateFixtureResetCodeV2({ expectedPageId: "p", recipeVersion: "2", fixtureManifestHash: "h", expectedFingerprint: "f" });
  assert.match(code, /status: "partial_failure"/);
  assert.match(code, /page\.id !== "p"/);
  assert.match(code, /reason: "duplicate-shapes"/);
  assert.match(code, /storage\.fixtureFingerprint = after\.observedFingerprint/);
});

test("V2 fixture reset recalculates and persists only a verified baseline", () => {
  const expectedFingerprint = fixtureFingerprint();
  const code = generateFixtureResetCodeV2({ expectedPageId: "p", recipeVersion: "2", fixtureManifestHash: "h", expectedFingerprint });
  const { result, state, writes } = executeReset(code);
  assert.equal(result.status, "ready");
  assert.equal(result.observedFingerprint, expectedFingerprint);
  assert.deepEqual(state, { fixtureManifestHash: "h", fixtureRecipeVersion: "2", fixtureFingerprint: expectedFingerprint });
  assert.deepEqual(writes, [["fixtureManifestHash", "h"], ["fixtureRecipeVersion", "2"], ["fixtureFingerprint", expectedFingerprint]]);
});

test("V2 fixture reset reports a post-reset mismatch without persisting", () => {
  const expectedFingerprint = fixtureFingerprint();
  const code = generateFixtureResetCodeV2({ expectedPageId: "p", recipeVersion: "2", fixtureManifestHash: "h", expectedFingerprint });
  const { result, state, writes } = executeReset(code, { broken: true });
  assert.equal(result.status, "partial_failure");
  assert.equal(result.reason, "geometry-or-children-mismatch");
  assert.deepEqual(state, {});
  assert.deepEqual(writes, []);
});

test("the bootstrap reset builds the fixture set without an expected fingerprint", () => {
  // Used for the first run on a fresh page, before any baseline exists.
  const code = generateFixtureResetCode();
  assert.match(code, /EVAL_FIX_Board/);
  assert.match(code, /EVAL_T12_old/);
  assert.doesNotMatch(code, /expectedFingerprint/);
});
