---
name: design-to-code
description: Extract measurements, styles, markup and token data from a focused Penpot selection for implementation.
---

# Design to Code

Identify the exact board or component, verify the focused page, and inspect before translating. Use `generateStyle`, `generateMarkup` and `generateFontFaces` on the selected shape array; do not infer measurements by eye.

## Runtime helper source
Install the single source with `node scripts/runtime-helpers.mjs`. Use `storage.helpers.auditPage()` for local token/accessibility findings and `storage.helpers.exportTokensDtcg()` or `storage.helpers.exportTokensRawSets()` for token export. This skill contains no duplicate audit/export implementation.

## Recipes
[references/extraction-recipes.md](references/extraction-recipes.md) holds the extraction patterns: the array signature shared by `generateStyle`/`generateMarkup`/`generateFontFaces`, SVG markup for icons instead of an export round trip, the token compiler commands, and the fidelity checks.

## Workflow
1. Read structure, dimensions, fills, typography, layout, tokens and component relationships.
2. Export CSS/markup/fonts from Penpot for the requested selection. For icons prefer SVG markup; for raster fills use an explicit local artifact.
3. Compile repository tokens through `tokens-to-css.mjs` or `css-to-tokens.mjs` rather than transcribing them manually. Preserve aliases, units, sets and extensions.
4. Map flex/grid semantics and component reuse to the target framework requested by the user.
5. Compare the result with a shape export and report any unavailable live capability or visual coverage gap.

## Safety
Never expose credentials, complete URLs, prompts or execute-code bodies. Penpot MCP tools do not write project files; create generated files locally and do not start servers or browsers for this skill.

## Evidence boundary
Compiler behavior is `local-test`; live generated CSS/markup and Plugin API compatibility are `live-required`, `live-pending`, and `not-verified` until a controlled run. This power complements official MCP, AI Kit, and [penpot-export](https://github.com/penpot/penpot-export), rather than claiming replacement or superiority.
