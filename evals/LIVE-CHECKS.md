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

**Open question, not fixed.** The font family `Atkinson Hyperlegible` was stored as
`["Atkinson Hyperlegible"]` but its `resolvedValue` came back as
`[["Atkinson", "Hyperlegible"]]`, which looks like Penpot splitting the name on the
space into two families. The repository's own sample export shows the same
`"Atkinson,Hyperlegible"` resolved value, so this is not new. Whether quoting the name
in the value avoids the split has not been tried. Treat font families containing spaces
as unreliable until it is.

## Not covered

- **The A/B evaluation.** It needs a fresh Kiro chat per run, with and without the
  power installed, which cannot be driven from inside a single session.
- `penpot.uploadMediaUrl` (task T09), which needs an approved public HTTPS fixture.
- `applyToken`, `addInteraction`, `createComponent` / `instance()`, `replaceColor`.
- `export_shape`, and visual fidelity of anything generated.
- The `storage.helpers` bundle from `scripts/runtime-helpers.mjs`, which was not
  executed against real Penpot.
- Any other Penpot version, and `penpot-local`.
