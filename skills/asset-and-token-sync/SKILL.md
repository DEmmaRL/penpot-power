---
name: asset-and-token-sync
description: Safely prepare local SVG/raster assets and synchronize Penpot tokens with repository formats.
---

# Assets and Tokens

Use `node scripts/prepare-asset.mjs` for local assets and the token CLIs for repository conversion. These commands are local contract tools; they do not contact Penpot.

## Runtime helper source
For live token reads, generate and install `node scripts/runtime-helpers.mjs` once, then call `storage.helpers.exportTokensDtcg()` or `storage.helpers.exportTokensRawSets()`. Do not paste duplicate traversal/export implementations into a skill.

## Recipes
[references/asset-recipes.md](references/asset-recipes.md) holds the method decision tree, the anti-patterns (no base64 chunking, no `uploadMediaUrl` for SVGs or private hosts, no `fetch()` in the sandbox), the `penpotUtils.importImage` signature, the remote-image opt-in flags, and the bidirectional token commands with their exit codes.

## Asset policy
- Local SVG uses strict native tokenization and `penpot.createShapeFromSvg`; dangerous elements, entities, event handlers, CSS `url()`, `data:`, `javascript:`, local references and remote references are rejected by default.
- Small local raster files use the generated `penpotUtils.importImage` payload and remain below the 15 KiB inline ceiling. Never chunk base64.
- A large raster requires an explicitly reviewed public HTTPS fixture or local MCP; this power does not claim SSRF protection for backend URL fetching.
- `--downscale` is macOS-only and returns stable `unsupported-platform` elsewhere. Temporary previews are removed.

## Token policy
Use `tokens-to-css.mjs` and `css-to-tokens.mjs` for deterministic DTCG, CSS and Tailwind conversion. New validation uses JSONL/contract metadata where applicable; `--check` is local, non-mutating and has stable exit codes. Validate aliases, cycles, collisions, types, units, active-set precedence and round-trippable names before writing output.

## Privacy
Only process files explicitly requested by the user. Keep keys, Authorization values, complete URLs and generated execute-code snippets out of reports. Label local mock tests separately from live evidence.

## Evidence boundary
Asset and token compiler checks are `local-test`; uploads, Plugin API compatibility, remote redirects and SSRF behavior are `live-required`. They are `live-pending` and `not-verified` until an approved real fixture and manifest exist. Prefer official MCP or [penpot-export](https://github.com/penpot/penpot-export) when those tools meet the need; this power is not a replacement.
