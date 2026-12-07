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

## Not covered

- **The A/B evaluation.** It needs a fresh Kiro chat per run, with and without the
  power installed, which cannot be driven from inside a single session.
- `penpot.uploadMediaUrl` (task T09), which needs an approved public HTTPS fixture.
- `applyToken`, `addInteraction`, `createComponent` / `instance()`, `replaceColor`.
- `export_shape`, and visual fidelity of anything generated.
- The `storage.helpers` bundle from `scripts/runtime-helpers.mjs`, and the
  `--penpot-js` token script from `scripts/css-to-tokens.mjs`, neither of which was
  executed against real Penpot.
- Any other Penpot version, and `penpot-local`.
