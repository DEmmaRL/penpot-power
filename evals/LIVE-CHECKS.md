# Live checks

One-time spot checks of the Plugin API against a real Penpot file. These are
observations, not the A/B evaluation: no `direct-mcp` versus `mcp-power` session has
been run, so nothing here supports a claim about the power's effect.

| | |
| --- | --- |
| Date | 2026-12-06 |
| Penpot | 2.18.3 (`penpot.version`) |
| File | A blank test file: one empty page, no tokens, components or colors |
| Transport | The `penpot` MCP server connected to this Kiro session |
| Cleanup | Every created shape and token set was removed. Verified by a follow-up query that found no leftovers. |

Each result is a single observation. One run on one version cannot show that a
behavior is stable, so treat anything marked "inconclusive" as open.

## Runbook step 1: Plugin API contract

All ten operations the verifiers require exist with the expected form: `currentPage`
(object), `penpot.library.local.colors` (collection), and methods
`penpotUtils.findShapes`, `penpot.createText`, `penpot.createBoard`,
`penpot.createRectangle`, `penpot.createEllipse`, `penpot.createShapeFromSvg`,
`penpotUtils.importImage`, `penpot.uploadMediaUrl`.

This settles the concern recorded in the earlier README: `penpotUtils.importImage` is
absent from Penpot's own overview but is present and callable.

## Behavior claims in the skills

| Claim | Result |
| --- | --- |
| `width` is read-only | **Confirmed**, but assigning throws a `TypeError` rather than failing silently |
| `resize(w, h)` changes size | **Confirmed** |
| Mutating `fills[0]` in place has no effect | **Contradicted.** The write did not throw, persisted after a re-fetch, and appeared in `generateStyle`. Whole-array assignment also works. |
| Colors keep the case you wrote | **Contradicted.** The API returns lowercase |
| `createText("")` fails | **Confirmed**, as a `null` return rather than an exception |
| `resize()` resets `growType` to `"fixed"` | **Confirmed**; setting it back to `"auto-width"` works |
| Auto-width settles in about 100 ms | **Inconclusive.** One run shrank 300 → 60 px by 100 ms; another was unchanged at 150 ms |
| `board.addFlexLayout()` reorders existing children | **Confirmed.** Three children `first, second, third` became `third, second, first` |
| `penpotUtils.addFlexLayout` preserves order | **Confirmed**, with a caveat: it was called with `'column'` and the board method defaults to `row`, so direction is confounded with the method |
| Grid cells are 1-based | **Consistent**: placing at `(1, 2)` read back as row 1, column 2 |
| `createShapeFromSvg` is synchronous | **Confirmed**; it returned a `group` at 24×24 |
| `importImage` places and scales a PNG | **Confirmed**; 8×8 PNG at width 64 gave 64×64 at the requested position |
| `generateStyle` takes `includeChildren` | **Not distinguishable.** Output was identical for `includeChildren`, `withChildren` and no option, with the child included each time. The docs now use Penpot's own name, `withChildren`. |
| `tokensByType` is tuples or objects | **Tuples observed** (`[type, tokens]`); the object form was not seen |
| `resolvedValue` and `Token.type` do not exist | **Contradicted.** Both exist, alongside `value` and `resolvedValueString` |
| `generateMarkup`, `generateFontFaces`, `tokenOverview` | Run and returned strings or data; contents were not checked for fidelity |

## Token import script (`css-to-tokens.mjs --penpot-js`)

Generated from `examples/tokens.css` (29 tokens) and run in a throwaway set, which was
removed afterwards.

**First attempt failed, and exposed a bug.** Penpot rejected `color.brand.hover`, whose
value is `{color.brand.primary}`, with `invalid-token-value`, because the script added
tokens alphabetically and `hover` sorts before `primary`. Penpot validates an alias at
the moment the token is added, so the target must already exist. The mock-based unit
tests missed this because the mock accepted any value. The generator now orders aliases
after their targets, and the unit tests run against a mock that enforces the rule.

**After the fix:**

| Check | Result |
| --- | --- |
| First run | 29 created, 0 updated, 0 removed |
| Second run, same input | 0 created, 29 updated, so it does not duplicate |
| Alias | `color.brand.hover` kept `{color.brand.primary}` and resolved to `#2563EB` |
| Collapsed name | `color.surface.base` was created and `color.surface` was absent |
| Types | color 11, fontFamilies 2, fontSizes 4, fontWeights 3, opacity 1, borderRadius 3, spacing 5 |
| Numeric values | stored as strings (`"16"`), resolved as numbers (`16`) |
| Missing or unexpected tokens | none |

**Font families with a space in the name** (resolved in a follow-up run). The family
`Atkinson Hyperlegible` was stored as `["Atkinson Hyperlegible"]` but its `resolvedValue`
came back as `[["Atkinson", "Hyperlegible"]]`, which looked like a split into two families.
Tested five forms of the same name:

| Value sent | `resolvedValue` |
| --- | --- |
| `Atkinson Hyperlegible` | `Atkinson`, `Hyperlegible` (split) |
| `"Atkinson Hyperlegible"` | `Atkinson Hyperlegible` (one family) |
| `'Atkinson Hyperlegible'` | `Atkinson Hyperlegible` (one family) |
| `"Atkinson Hyperlegible", sans-serif` | `Atkinson Hyperlegible`, `sans-serif` |
| `Outfit` (control) | `Outfit` |

Quoting fixes the resolved value, and the quotes are kept in `value` as literal characters.
**The split has no visible effect here.** A text with the unquoted token applied received
`fontFamily: "Atkinson Hyperlegible"` (id `gfont-atkinson-hyperlegible`), identical to the
quoted one. `penpot.fonts.findByName` matched `Atkinson` and `Hyperlegible` alone to the same
font, so Penpot resolves by partial name. That leaves one untested risk: a family whose first
word is shared with a different font (for example another font starting with `Noto`) could
resolve to the wrong one. The importer was left unchanged, because quoting would put literal
quote characters into `value` and complicate the export round trip for no demonstrated gain.

**Applying tokens and the keys they leave on a shape** (`shape.tokens`):

| Applied | Key left on the shape |
| --- | --- |
| color, `['fill']` | `fill` |
| color, `['strokeColor']` | `strokeColor` |
| fontSizes | `fontSize` |
| fontWeights | `fontWeight` |
| fontFamilies | `fontFamily` (not `fontFamilies`) |
| opacity | `opacity` |
| borderRadius | `borderRadiusTopLeft`, `...TopRight`, `...BottomRight`, `...BottomLeft` |

`auditPage` looks for `fill`, `strokeColor` and `fontSize`, which all match. Passing a
property list failed in two cases: `applyToken(token, ['fontFamilies'])` and
`applyToken(token, ['all'])` both threw "should be a set of strings", while omitting the
list worked for every type tried, and `['fill']`, `['strokeColor']`, `['fontSize']` worked.

## Runtime helpers (`runtime-helpers.mjs`)

Installed the generated bootstrap and ran it against a page of known fixtures: two
boards, rectangles named `button`, `Button`, `PrimaryButton` and `Background`, a
rectangle with its fill and stroke bound to a token, a low-contrast text, an off-scale
text, and a flex layout with 5 px gaps. All were removed afterwards.

Install, `healthcheck`, `nextBoardPosition`, `contrastRatio` (21 for black on white,
1.61 for `#CCCCCC` on white) and both token exporters worked. The exports then went
through `tokens-to-css.mjs` without changes, giving `:root` and `@theme` output.

**The audit had four defects that the mock-based tests could not see**, because that
mock returned the root board from `findShapes` and used hyphenated token keys. All four
are fixed, with tests built on a mock that copies the observed behavior:

| Defect | What Penpot actually does | Fix |
| --- | --- | --- |
| A stroke bound to a token was not counted as bound | The binding key is `strokeColor`; the code looked for `stroke-color` and `stroke` | Check `strokeColor` first |
| `EVAL_LIVE4_Button` and `PrimaryButton` were not treated as interactive | `_` is a word character, so a `\b` match fails | Split camelCase and separators before matching |
| `auditPage(board)` skipped the board's own fill and flex gaps | `findShapes` returns descendants only, never the root | Include a scoped board explicitly |
| Auditing the page root audited the root frame | Every read of `penpot.currentPage.root` returns a new object, so `===` is always false | Compare by `id` |

Re-run live after the first three fixes: bound count 2, all three button names flagged
and `Background` not, a scoped audit of the board reported its fill and both gaps, and
gap 12 passed on a 4 px grid but failed on an 8 px grid. The fourth fix (identity) was
confirmed as a cause by a direct probe (`root === root` is `false`, `root.id === root.id`
is `true`) and by a unit test, and was not re-run through the full live scenario.

Limits of this check: the contrast result depends on the nearest ancestor fill, so
gradients, images and semi-transparent fills are not modeled; the interactive-name
match is a heuristic; and an empty page reports `coverage: 100%` next to
`strictBoundCoverage: 0%`, which reads oddly but is a division guard.

## Not covered

- **The A/B evaluation.** It needs a fresh Kiro chat per run, with and without the
  power installed, which cannot be driven from inside a single session.
- `penpot.uploadMediaUrl` (task T09), which needs an approved public HTTPS fixture.
- `applyToken`, `addInteraction`, `createComponent` / `instance()`, `replaceColor`.
- `export_shape`, and visual fidelity of anything generated.
- Any other Penpot version, and `penpot-local`.
