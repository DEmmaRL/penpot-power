---
name: read-inspect
description: Inspect a Penpot file read-only: pages, shapes, design-system metadata, token compliance, accessibility and exports.
---

# Inspect a Penpot File

Use this skill to build an accurate model before changing a file. Tools must be reachable through `connection-setup`; verify the focused page first and keep this skill read-only.

## Runtime helper source
Use `node scripts/runtime-helpers.mjs --call=healthcheck` before inspection and install the generated bootstrap through `execute_code`. Reuse `storage.helpers.healthcheck()`, `storage.helpers.auditPage()`, `storage.helpers.exportTokensDtcg()`, `storage.helpers.exportTokensRawSets()` and `storage.helpers.nextBoardPosition()`; do not copy their implementations into a skill.

## Recipes
[references/inspection-recipes.md](references/inspection-recipes.md) holds the read-only `execute_code` patterns: the `no_page` precondition guard, depth-capped `shapeStructure`, scoped `findShapes`, design-system discovery, and `export_shape` modes.

## Inspection workflow
1. Check the focused page and report `no_page` rather than dereferencing a missing root.
2. Use `penpotUtils.shapeStructure(page.root, depth)` for hierarchy and `findShapes` for scoped queries.
3. Discover colors, typography, components and tokens with the Plugin API or the runtime helper exports. Report active versus inactive sets and distinguish bound tokens from matching raw values.
4. Run `storage.helpers.auditPage(root, options)` for token coverage, grid deviations, WCAG contrast and touch-target findings. The report is local contract evidence, not proof of live Plugin API compatibility.
5. Use `export_shape` only when a visual check is necessary; do not mutate the file.

## Reporting
Summarize page and board inventory, design-system metadata, `coverage`, `strictBoundCoverage`, deviations, accessibility issues and any unavailable/live-pending evidence. Never print credentials, complete URLs, prompts or generated `execute_code` bodies.

## Evidence boundary
Contract tests are `local-test`; Plugin API and export behavior are `live-required`. Until a real run supplies versioned evidence, report them as `live-pending` and `not-verified`. Use official MCP directly when that is sufficient; this power is an optional layer, not a replacement for MCP, AI Kit, or [penpot-export](https://github.com/penpot/penpot-export).
