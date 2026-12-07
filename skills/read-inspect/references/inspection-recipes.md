# Inspection recipes

Read-only `execute_code` patterns for exploring a Penpot file. Keep every call in
this file read-only.

## Tools

| Tool | Purpose |
| --- | --- |
| `high_level_overview` | Fast summary of the focused page; a good first call |
| `penpot_api_info` | Fetch Plugin API documentation on demand |
| `execute_code` | Run JavaScript in the plugin context; the main workhorse |
| `export_shape` | Export a shape as PNG/SVG, returned inline as base64 |

Tool names are prefixed with the server's name in the user's Kiro config (for example
`penpot:execute_code`). Call the tool whose prefix matches the target instance.

## Precondition guard

`penpot.currentPage` is null when no file or page is focused. Guard before touching
`.root`, otherwise the failure surfaces as an opaque `TypeError`:

```javascript
if (!penpot.currentPage) return { status: "no_page", error: "No Penpot page is focused." };
```

## 1. Hierarchy

`shapeStructure` takes a shape plus an optional max depth. Cap the depth on large
files so the response does not flood the context window.

```javascript
if (!penpot.currentPage) return { status: "no_page" };
return penpotUtils.shapeStructure(penpot.currentPage.root, 4);
```

## 2. Scoped queries

```javascript
const boards = penpotUtils.findShapes(s => s.type === "board", penpot.currentPage.root);
return boards.map(b => ({ name: b.name, x: b.x, y: b.y, w: b.width, h: b.height }));
```

On large files, scope `findShapes` to a specific board instead of
`penpot.currentPage.root`.

## 3. Design-system discovery

```javascript
if (!penpot.currentPage) return { status: "no_page" };
const all = penpotUtils.findShapes(() => true, penpot.currentPage.root);
const colors = new Set();
for (const s of all) for (const f of s.fills || []) if (f.fillColor) colors.add(f.fillColor);
const lib = penpot.library.local;
return {
  colors: [...colors],
  textStyles: all.filter(s => s.type === "text").map(s => ({ fontSize: s.fontSize, fontWeight: s.fontWeight })),
  libraryColors: lib.colors.map(c => ({ name: c.name, color: c.color })),
  libraryTypographies: lib.typographies.map(t => t.name),
  componentCount: lib.components.length,
  tokens: penpotUtils.tokenOverview ? penpotUtils.tokenOverview() : {}
};
```

Report active versus inactive token sets, and distinguish a **bound** token
(`shape.tokens[prop]` is set) from a raw value that merely happens to match a token.
Only the bound case survives a token change.

## 4. Token, grid and accessibility audit

The linter lives in `scripts/runtime-helpers.mjs`, not in this file. Install it once
per session and call it:

```bash
node scripts/runtime-helpers.mjs --call=audit
```

Then from any later `execute_code` call:

```javascript
return storage.helpers.auditPage(penpot.currentPage.root, { gridBase: 8 });
```

It reports `coverage`, `strictBoundCoverage`, off-system fill and stroke colors,
off-scale font sizes, off-grid flex gaps, WCAG AA text contrast failures, and
interactive targets under 24×24 px. Do not reimplement it inline.

## 5. Visual check

Call `export_shape` with a shape ID, `"selection"` (the user's first selected shape)
or `"page"`, and `mode: "shape"` (default) or `"fill"` (raw image fill, PNG only).
Use it only when structure alone is not enough.

## `execute_code` notes

- Globals: `penpot`, `penpotUtils`, `storage`. `storage` persists across calls, so
  snapshot `penpot.selection` there if the user may change their selection.
- Never `console.log` a value you also `return`; console output is captured
  separately and you pay for the payload twice.

## Reporting

Summarize the page and board inventory, the discovered palette and type scale,
`coverage` and `strictBoundCoverage`, deviations, accessibility findings, and any
evidence that is unavailable or live-pending. Never print credentials, complete
URLs, prompts, or generated `execute_code` bodies.

---

*Adapted from [github/awesome-copilot](https://github.com/github/awesome-copilot)
(MIT) and the [penpot/penpot MCP docs](https://github.com/penpot/penpot/blob/main/mcp/README.md)
(MPL-2.0). Some portions remain substantially similar to the MIT source; see
[NOTICE](../../../NOTICE).*

## Evidence boundary

These recipes are `local-test` contract evidence. Plugin API and export behavior are
`live-required` and remain `live-pending`/`not-verified` until a controlled run
records them.
