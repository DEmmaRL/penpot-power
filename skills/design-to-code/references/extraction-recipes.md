# Extraction recipes

Pull real values out of Penpot rather than estimating them from a screenshot.

## Generators expect an array of shapes

`generateStyle`, `generateMarkup` and `generateFontFaces` all take an **array**.
`generateFontFaces` is async.

```javascript
if (!penpot.currentPage) return { status: "no_page" };
const target = penpotUtils.findShapes(s => s.name === "TargetBoard", penpot.currentPage.root)[0];
if (!target) return { status: "not_found", error: "No shape named 'TargetBoard' on the focused page." };

const css = penpot.generateStyle([target], { type: "css", withChildren: true });
const fontFaces = await penpot.generateFontFaces([target]);
const html = penpot.generateMarkup([target], { type: "html" });
return { css, fontFaces, html };
```

`withChildren` is the option name Penpot's own overview documents. A live check on
2.18.3 produced identical output for `withChildren`, `includeChildren`, and no option
at all, with the child shape included in every case, so the option had no observable
effect there. Keep the documented name and verify child coverage in the result.

Treat this output as the source of truth for colors, spacing, radii, typography,
webfonts and DOM structure. Never `console.log` the returned `css` or `html`;
returning it is enough and avoids duplicating a large payload.

## Icons

Use `penpot.generateMarkup(shapes, { type: "svg" })` for icons. It avoids an
`export_shape` round trip and keeps the vector editable in code. Use `export_shape`
only for raster images and raw image fills.

## Structure, tokens and measurements

```javascript
const structure = penpotUtils.shapeStructure(penpot.currentPage.root, 4);
const tokens = penpotUtils.tokenOverview ? penpotUtils.tokenOverview() : {};
return { structure, tokens };
```

Inspect nesting, `shape.width` / `shape.height`, positions, fills, `fontSize`,
`fontWeight`, and bound tokens via `shape.tokens`.

Run `storage.helpers.auditPage()` (see the `read-inspect` skill) on the target board
before translating. It flags off-system hex colors and unlinked font sizes, so you
normalize them to tokens instead of freezing accidental values into code.

## Compile tokens deterministically

Export the file's tokens with `asset-and-token-sync`, then compile them rather than
transcribing them by hand:

```bash
# CSS custom properties (:root)
node scripts/tokens-to-css.mjs tokens.json tokens.css

# Tailwind v4 theme block (@theme)
node scripts/tokens-to-css.mjs tokens.json theme.css --theme

# Tailwind v3 JavaScript config module
node scripts/tokens-to-css.mjs tokens.json tailwind.tokens.js --tailwind
```

The compiler resolves `{alias}` chains, normalizes unitless dimensions to `px`,
quotes font families that need it, and reports types with no CSS form instead of
dropping them. `examples/` holds a checked-in sample export with its three compiled
outputs.

## Translate to the target stack

- Map Penpot flex layouts to CSS flexbox, grid layouts to CSS Grid; preserve gap and
  direction.
- Reuse real codebase components where the design reuses Penpot components.
- Keep board and component names aligned with the generated component names.
- Ask which framework and convention to target when the project has not established
  one.

## Verify fidelity

- Compare the rendered result against an `export_shape` of the board.
- Check spacing, font sizes and colors against the extracted CSS.
- Confirm semantic elements, contrast, focus states and touch target sizes survived.
- Round sub-pixel values sensibly; Penpot reports fractional sizes.

## Sandbox boundary

Penpot MCP servers run in an isolated plugin sandbox and never write to your
project directory. Generate files locally with your normal file tools and use Penpot
only as the design and style source. Do not start servers or browsers for this skill.

---

*Adapted from [github/awesome-copilot](https://github.com/github/awesome-copilot)
(MIT) and the [penpot/penpot MCP docs](https://github.com/penpot/penpot/blob/main/mcp/README.md)
(MPL-2.0). Some portions remain substantially similar to the MIT source; see
[NOTICE](../../../NOTICE).*

## Evidence boundary

Compiler behavior is `local-test`. Live generated CSS and markup, and Plugin API
compatibility, are `live-required` and remain `live-pending`/`not-verified` until a
controlled run records them.
