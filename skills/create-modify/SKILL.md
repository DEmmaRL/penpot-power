---
name: create-modify
description: Create and modify Penpot boards, shapes, layouts, components and interactions through the focused page.
---

# Create & Modify Penpot Designs

Inspect first with `read-inspect`, confirm the focused page, and use the existing design system. Ask for brand/token constraints when they are not discoverable.

## Runtime helper source
Generate the bootstrap with `node scripts/runtime-helpers.mjs` and reuse `storage.helpers.nextBoardPosition()` for placement. This skill contains interpretation and guardrails only; it does not duplicate helper implementations.

## Plugin API rules
Read [references/plugin-api-rules.md](references/plugin-api-rules.md) before writing mutation code. It covers the behavior that causes most failed writes: read-only `width`/`height` and `parentX`/`parentY`, `fills`/`strokes`/`shadows` that should always be assigned as whole arrays, `growType` resetting on `resize()` and its non-immediate settling, which flex method preserves child order, and 1-based CSS Grid cell placement. It also carries the building-block table and the component, grid and interaction patterns.

## Guardrails
- Verify `penpot.currentPage` and the intended page before every mutation.
- Place new boards using `nextBoardPosition` and confirm they do not overlap existing top-level boards.
- Use `resize()` for dimensions, `penpotUtils.setParentXY()` for parent coordinates, and assign complete `fills`/`strokes` arrays.
- Pass a non-empty string to `createText`; set `growType` after resizing when auto sizing is required.
- Add flex layouts before children on empty containers, or use the Penpot utility for existing children; preserve child order.
- Do not rename or restructure existing shared components unless requested. Prefer small, reversible mutation batches and validate with a read-only query/export.

## Patterns
Reuse native tokens and components instead of hardcoding values. Keep page focus, intended effects and any unavailable API capability visible in the result. When no design system exists, fall back to [references/design-defaults.md](references/design-defaults.md) and offer to formalize it.

## Evidence boundary
Guardrail tests are `local-test`; real Plugin API mutation is `live-required` and remains `live-pending`/`not-verified` without a controlled manifest. This power adds workflow guidance but does not replace official MCP, AI Kit, or [penpot-export](https://github.com/penpot/penpot-export).
