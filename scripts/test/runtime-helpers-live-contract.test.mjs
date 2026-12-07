// Contract tests for the audit helper, using a mock that copies behavior observed on
// a real Penpot 2.18.3 file (see evals/LIVE-CHECKS.md). The older mock in
// runtime-helpers.test.mjs returned the root board from findShapes and used
// hyphenated token keys, so it could not see the three defects these tests cover.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installRuntimeHelpers } from "../runtime-helpers.mjs";

function shape(props) {
  return { children: [], fills: [], strokes: [], ...props };
}

function buildEnv({ children = [], rootProps = {} } = {}) {
  const pageRoot = shape({ id: "page-root", name: "Root Frame", type: "board", children: [] });
  const board = shape({
    id: "board",
    name: "Screen",
    type: "board",
    width: 400,
    height: 300,
    fills: [{ fillColor: "#FFFFFF" }],
    parent: pageRoot,
    ...rootProps
  });
  for (const child of children) child.parent = board;
  board.children = children;
  pageRoot.children = [board];

  // Real findShapes returns the descendants of `root`, not `root` itself.
  const descendants = root => (root.children || []).flatMap(child => [child, ...descendants(child)]);
  // Real Penpot returns a new wrapper object on every property read, so
  // `penpot.currentPage.root === penpot.currentPage.root` is false and only ids are
  // stable. Model that, otherwise identity comparisons look correct in tests and fail live.
  const penpot = {
    get currentPage() {
      return {
        id: "p",
        name: "Page 1",
        get root() {
          return { ...pageRoot };
        }
      };
    },
    library: { local: { colors: [], tokens: { sets: [] } } }
  };
  const penpotUtils = { findShapes: (predicate, root) => descendants(root || pageRoot).filter(predicate) };
  return { penpot, penpotUtils, board, pageRoot, helpers: installRuntimeHelpers(penpot, penpotUtils, {}) };
}

test("a stroke bound to a token is counted as bound (Penpot's key is strokeColor)", () => {
  const rect = shape({
    id: "r",
    name: "Card",
    type: "rectangle",
    width: 100,
    height: 100,
    fills: [{ fillColor: "#0066FF" }],
    strokes: [{ strokeColor: "#0066FF" }],
    tokens: { fill: "color.primary", strokeColor: "color.primary" }
  });
  const { helpers } = buildEnv({ children: [rect] });

  const report = helpers.auditPage();
  // fill + stroke on the rectangle. The board's own white fill is not bound.
  assert.equal(report.boundTokenCount, 2, "both the fill and the stroke binding must count");
});

test("interactive names are recognized across underscore, camelCase and kebab separators", () => {
  const names = ["EVAL_LIVE4_Button", "PrimaryButton", "Button_Primary", "close-btn", "Submit CTA", "iconBtn"];
  const small = names.map((name, index) =>
    shape({ id: `s${index}`, name, type: "rectangle", width: 20, height: 20 })
  );
  const { helpers } = buildEnv({ children: small });

  const flagged = helpers
    .auditPage()
    .a11yIssues.filter(issue => issue.rule === "WCAG-2.5.8-target-size")
    .map(issue => issue.shape);
  for (const name of names) assert.ok(flagged.includes(name), `${name} must be treated as interactive`);
});

test("names that merely contain the letters are not treated as interactive", () => {
  const plain = ["Background", "Card", "Hero image", "Input" + "ted", "Abutton"].map((name, index) =>
    shape({ id: `p${index}`, name, type: "rectangle", width: 20, height: 20 })
  );
  const { helpers } = buildEnv({ children: plain });
  const flagged = helpers.auditPage().a11yIssues.filter(issue => issue.rule === "WCAG-2.5.8-target-size");
  assert.deepEqual(flagged, [], "substrings inside a word must not match");
});

test("auditing a specific board also audits that board's own fill and flex gaps", () => {
  const { helpers, board } = buildEnv({ rootProps: { flex: { rowGap: 5, columnGap: 5 } } });
  assert.equal(board.children.length, 0, "the board has no children, so only its own properties exist");

  const report = helpers.auditPage(board);
  assert.equal(report.totalAudited, 3, "one fill and two flex gaps belong to the board itself");
  const props = report.deviations.map(deviation => deviation.prop).sort();
  assert.deepEqual(props, ["columnGap", "fill", "rowGap"]);
});

test("a stricter grid base changes the verdict for a scoped board", () => {
  const { helpers, board } = buildEnv({ rootProps: { flex: { rowGap: 12, columnGap: 12 } } });
  const gaps = options => helpers.auditPage(board, options).deviations.filter(d => d.prop.endsWith("Gap"));
  assert.equal(gaps({ gridBase: 4 }).length, 0, "12 sits on a 4px grid");
  assert.equal(gaps({ gridBase: 8 }).length, 2, "12 is off an 8px grid");
});

test("auditing the whole page does not count the page's own root frame", () => {
  const { helpers, penpot, pageRoot } = buildEnv();
  pageRoot.fills = [{ fillColor: "#ABCDEF" }];
  assert.notEqual(penpot.currentPage.root, penpot.currentPage.root, "the mock must model unstable identity");

  const whole = helpers.auditPage();
  assert.ok(!whole.deviations.some(deviation => deviation.actual === "#ABCDEF"), "page root is not a design shape");

  const explicitRoot = helpers.auditPage(penpot.currentPage.root);
  assert.ok(!explicitRoot.deviations.some(deviation => deviation.actual === "#ABCDEF"));
});
