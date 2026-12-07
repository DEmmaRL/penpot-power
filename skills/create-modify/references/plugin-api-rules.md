# Penpot Plugin API rules and patterns

Non-obvious behavior of the Penpot Plugin API inside `execute_code`. These rules are
not stated in the MCP tool descriptions, and most failed mutations trace back to one
of them.

## Rules that cause the most failures

- `width` and `height` are **read-only**. Use `shape.resize(w, h)`. Assigning to
  `shape.width` throws a `TypeError` ("which has only a getter") and leaves the size
  unchanged. *Observed on Penpot 2.18.3.*
- `parentX` / `parentY` and `boardX` / `boardY` are **read-only**. Use
  `penpotUtils.setParentXY(shape, x, y)`.
- `fills`, `strokes` and `shadows` are documented as read-only in place. Always
  assign a whole new array, which is the documented form and always works:
  `shape.fills = [{ fillColor: "#FF5533", fillOpacity: 1 }]`.
  **Caveat from a live check on 2.18.3:** writing `shape.fills[0].fillColor = ...`
  did *not* throw, and the new value persisted (it read back after a re-fetch and
  appeared in `generateStyle` output). So the "cannot mutate in place" rule is a
  documented contract, not enforced behavior in that version. Do not depend on
  either behavior; assign whole arrays. The API also returns colors lowercased
  (`#00aa55`) regardless of the case you wrote.
- `createText("")` returns `null` rather than throwing, so the failure shows up
  later as a `TypeError` on the null. Always pass a non-empty string.
- `text.resize()` resets `growType` to `"fixed"`. Set `text.growType = "auto-width"`
  or `"auto-height"` **after** resizing when you want auto-sizing. *Observed.*
- `shape.applyToken(token, properties)`: the property list is picky. `['fill']`,
  `['strokeColor']` and `['fontSize']` worked; `['fontFamilies']` and `['all']` threw
  "should be a set of strings". Omitting the list worked for every type tried and is the
  safest form. The key left in `shape.tokens` can differ from the token type: a
  `fontFamilies` token appears as `fontFamily`, and a `borderRadius` token as four
  `borderRadius*` corner keys. *Observed on 2.18.3.*
- `growType` bounds updates and `shape.applyToken(...)` are not immediate. In one
  run an auto-width text shrank from 300 to its 60 px content width within 100 ms;
  in another it was still unchanged at 150 ms. Poll for the expected value rather
  than trusting a fixed delay, and do not read geometry in the same synchronous
  block.
- `createShapeFromSvg` is synchronous. The `createShapeFromSvgWithImages` variant
  returns a Promise and must be awaited.

## Flex layout and child ordering

- On an **empty** board, call `const flex = board.addFlexLayout()`.
- On a container that **already has children**, call
  `penpotUtils.addFlexLayout(container, dir)` so existing children keep their visual
  order. `board.addFlexLayout()` on a populated container can reorder them.
- Append children in visual order with `board.appendChild(shape)`, background first.
  Use `board.insertChild(index, shape)` for a 0-based position.
- Layout `verticalSizing` and `horizontalSizing` default to `"fix"`. Set `"auto"`
  when the container should grow to fit content, or `"fill"` on `child.layoutChild`
  to stretch a child.

## CSS Grid layout

Grid suits multi-column dashboards and page shells. Cells are **1-based**.

```javascript
const grid = board.addGridLayout();
grid.rowGap = 16;
grid.columnGap = 16;
grid.verticalPadding = 24;
grid.horizontalPadding = 24;

// Track types: "flex" (fr), "fixed" (px), "auto", "percent"
grid.addColumn("fixed", 240); // sidebar
grid.addColumn("flex", 1);    // main content
grid.addRow("fixed", 64);     // header
grid.addRow("flex", 1);       // body

grid.appendChild(sidebarBoard, 1, 1);
sidebarBoard.layoutCell.rowSpan = 2;
grid.appendChild(headerBoard, 1, 2);
grid.appendChild(mainBoard, 2, 2);
```

## Building blocks

| Call | Purpose |
| --- | --- |
| `penpot.createBoard()` | A screen or frame |
| `penpot.createRectangle()` / `penpot.createEllipse()` | Surfaces, cards, dividers, badges |
| `penpot.createText("label")` | Text; requires a non-empty string |
| `board.addFlexLayout()` | Flex layout on a new/empty board, then available as `board.flex` |
| `penpotUtils.addFlexLayout(container, dir)` | Flex layout on a container that already has children |
| `board.addGridLayout()` | CSS Grid layout, then available as `board.grid` |
| `penpot.library.local.components` | Reuse existing components |
| `penpot.library.local.createComponent([shape])` | Create a reusable component |
| `component.instance()` | Instantiate a component |
| `penpot.library.local.tokens` | Token catalog; apply with `shape.applyToken(token, properties)` |
| `penpot.shapesColors(shapes)` | Inspect every color used across a shape set |
| `penpot.replaceColor(shapes, oldColor, newColor)` | Bulk re-theme in one call, no manual shape loop |
| `penpot.createPage()` / `await penpot.openPage(page)` | Organize multi-page flows |

## Components

When an element repeats twice or more, promote it:

```javascript
const comp = penpot.library.local.createComponent([buttonBoard]);
comp.name = "UI / Button / Primary";

const instance = comp.instance();
parentBoard.appendChild(instance);
```

## Prototyping interactions

```javascript
ctaButton.addInteraction("click", {
  type: "navigate-to",
  destination: dashboardBoard,
  animation: { type: "push", direction: "left", duration: 300, easing: "ease-in-out" }
});
```

## Board placement

New boards must not overlap existing ones. Install the runtime helpers with
`node scripts/runtime-helpers.mjs` and call
`const { x, y } = storage.helpers.nextBoardPosition(100);` rather than recomputing
the scan inline.

Spacing conventions: about 100 px between screens in one flow, 200 px or more
between separate flows, and aligned `y` for screens in a row.

## `execute_code` discipline

- Globals are `penpot`, `penpotUtils` and `storage`. `storage` persists across calls
  in a session, so put `penpot.selection` snapshots and `storage.helpers` there.
- Never `console.log` a value you also `return`. The runtime captures console output
  separately, so you receive the payload twice and pay for it twice.

---

*Adapted from [github/awesome-copilot](https://github.com/github/awesome-copilot)
(MIT) and the [penpot/penpot MCP docs](https://github.com/penpot/penpot/blob/main/mcp/README.md)
(MPL-2.0). Some portions remain substantially similar to the MIT source; see
[NOTICE](../../../NOTICE).*

## Evidence boundary

Every rule here is derived from Penpot Plugin API documentation and prior sessions,
not from a verified live run in this repository. Plugin API behavior is
`live-required` and remains `live-pending`/`not-verified` until a controlled run
records it.
