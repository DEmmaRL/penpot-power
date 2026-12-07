# Changelog

All notable changes to **Penpot Power for Kiro** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Documentation only: `LIVE-CHECKS.md` resolves the font-family question. A name with a
  space resolves to two families when unquoted and one when quoted, but the text still
  receives the right font because Penpot matches by partial name, so the importer is
  unchanged. It also records which keys `applyToken` leaves in `shape.tokens` and that a
  property list such as `['fontFamilies']` or `['all']` throws while omitting it works.

## [0.2.1] - 2026-12-06

### Changed
- **`mcp.json` is now empty.** Kiro reported "the MCP server configuration is not valid,
  so this server was skipped" for both `penpot-local` and `penpot-remote`. The Agent
  Plugins specification (section 7.2) forbids placeholder expansion in a server `url`,
  forbids credentials inside a package, and allows plain HTTP only for `localhost` or a
  loopback IP. The old entries broke all three: `${PENPOT_REMOTE_KEY}` stayed literal in
  the URL, the key belonged in the URL, and `penpot.localhost` is not loopback. They had
  never loaded. Users add the Penpot server to their user-level `~/.kiro/settings/mcp.json`
  instead; the README, `connection-setup` and the runbook now say so.
- The `penpot-local` / `penpot-remote` tool prefixes and the `PENPOT_*` environment
  variables no longer exist in the docs. The tool prefix is the name the user gives the
  server in their own config.

### Added
- `scripts/mcp-config.mjs`, run by `npm run validate`, enforces those specification rules
  on `mcp.json`: no placeholders in `url`, `headers` or `command`, no credentials in a URL
  or header, HTTPS unless loopback, closed field sets, and a matching `$schema` version.
  It reproduces the exact failure Kiro reported against the previous file.
- `evals/LIVE-CHECKS.md`: the first checks against a real Penpot file (2.18.3). All
  ten Plugin API operations the verifiers need exist with the expected shape, so the
  `penpotUtils.importImage` concern is settled. No A/B evaluation has been run.

### Fixed
- `runtime-helpers.mjs` `auditPage`, found by running it against a real Penpot file:
  a stroke bound to a token was not counted as bound (Penpot's key is `strokeColor`);
  names such as `PrimaryButton` or `Button_Primary` were not treated as interactive;
  auditing one board skipped that board's own fill and flex gaps; and auditing the page
  root audited the root frame, because Penpot returns a new object on every read so
  identity comparison never matches. The old mock hid all four. New tests model the
  observed behavior.
- `connection-setup`: the advice to add the site to Chrome's "Always keep these sites
  active" list does nothing when Memory Saver is off, which is how one user hit
  `no heartbeat for 49s` with both domains listed. The docs now lead with keeping the
  Penpot tab visible in its own window.
- `css-to-tokens.mjs --penpot-js`: the generated script failed on a real Penpot file
  because it added tokens alphabetically, so an alias such as `color.brand.hover` was
  added before the `color.brand.primary` it references and Penpot rejected it. Aliases
  are now ordered after their targets. Verified live: 29 tokens created, then 29
  updated on a second run.
- CI on Windows failed five tests because Windows checked files out with CRLF, which
  broke the four `examples/` byte comparisons and pushed a 160-character line to 161
  in the length check. Added `.gitattributes` forcing LF, and the length check now
  splits on CRLF.
- `plugin-api-rules.md`: assigning to `width` throws a `TypeError` rather than
  failing silently.
- `plugin-api-rules.md`: the claim that `fills[0]` cannot be mutated in place was
  contradicted live. The write persisted. The rule now says to assign whole arrays
  as the documented form, and records the observation.
- `asset-recipes.md`: removed the claim that `resolvedValue` and `Token.type` do not
  exist. Both do. This also corrects the 0.1.0 entry below, which made the same claim.
- `extraction-recipes.md`: `generateStyle` now uses Penpot's documented
  `withChildren` option. The previous `includeChildren` had no observable effect.
- The "about 100 ms" settling delay is now described as unreliable: one run settled
  within 100 ms and another had not by 150 ms.

## [0.2.0] - 2026-10-31

### Added
- `examples/`: a committed W3C DTCG token export with its three compiled outputs
  (`:root` CSS, Tailwind v4 `@theme`, Tailwind v3 config) and a reverse-compiled
  round trip. `scripts/test/examples-golden.test.mjs` regenerates all four and
  compares bytes, giving the determinism claim an actual regression test.
  `npm run examples:build` regenerates them.
- Four on-demand skill references carrying the Plugin API knowledge:
  `create-modify/references/plugin-api-rules.md`,
  `read-inspect/references/inspection-recipes.md`,
  `asset-and-token-sync/references/asset-recipes.md`, and
  `design-to-code/references/extraction-recipes.md`.
- `scripts/validate-repo.mjs` gained three checks: `plugin.json` and
  `package.json` versions must agree, relative markdown links in the skill docs
  must resolve, and no line of source in `scripts/` or `evals/` may exceed 160
  characters (embedded generated-source strings are exempt).
- CI now runs on macOS and Windows alongside the Linux Node 18/20/22 matrix, so
  the cross-platform claim for the asset bridge is exercised rather than asserted.

### Changed
- Standardized all design tokens on the **W3C Design Tokens Community Group
  (DTCG)** format (`$value`, `$type`, `$extensions`), making token exports
  natively compatible with Amazon Style Dictionary and Tokens Studio while
  preserving raw `{ sets: [...] }` exports for multi-set backups and evaluation
  task T10.
- `mcp.json` connects natively over `streamable-http` instead of the
  `mcp-remote` stdio proxy, so the MCP key is no longer passed as a command-line
  argument. The proxy form remains documented as a fallback.
- Skills keep short bodies and delegate detail to `references/`, so activating a
  skill stays cheap while the rules remain reachable.
- Evaluation arms narrowed from five to two. `direct-mcp` and `mcp-power` differ
  only in whether the power is installed, which is the only claim this repository
  makes. Default repetitions dropped from 5 to 3, so a full run is 78 sessions
  rather than 325. `assertArmSeparation` now enforces the general rule that an
  arm may not pool outside its registered group.
- Every module in `scripts/` and `evals/` was reformatted for reviewability.
  `aggregateStats`, which computes the denominators behind every statistic, was
  previously a single line over 400 characters.
- `npm test` is now bare `node --test`, using Node's own discovery instead of
  shell glob expansion, which `cmd.exe` does not perform.
- `examples/` and both manifests moved to 0.2.0; the previous 0.1.0 no longer
  described the repository's contents.

### Removed
- The duplicate statistics implementation in `scripts/eval-harness.mjs`
  (`wilsonInterval`, `analyzeEvalCsv`, `formatEvalReportMarkdown`, and a second
  copy of the same z constant). The harness is now a CLI shell over
  `evals/stats.mjs` and `evals/results.mjs`.
- The legacy CSV result adapter (`evals/csv.mjs`, `readCsv`, `legacyRow`). It
  constructed rows without calling `validateResultRow`, so an unchecked log could
  become an apparent pass rate. JSONL v2 is the only result format.
- The legacy A/B schedule in `evals/schedule.mjs`, whose `"A"` and `"B"` arms were
  not valid registered arms.
- The speculative "Future Roadmap" section from `README.md`. One of its five
  items (GitHub Actions CI) had already shipped.

### Fixed
- `scripts/token-validation.mjs`: within-set duplicate token names and
  leaf/branch collisions were never detected. `validateSets` read `bySet.get(...)`
  but never wrote to the map, so the name set was empty on every token. A `sets`
  export containing both now exits 5 instead of reporting `valid`; duplicates
  across different sets remain allowed as overrides.
- `scripts/css-to-tokens.mjs`: a missing or unreadable input printed a raw Node
  stack trace and exited 1. It now exits 3, matching the documented input code
  and `tokens-to-css.mjs`.
- Three Windows-unsafe path derivations in `evals/task-catalog.mjs`,
  `evals/schedule.mjs` and `scripts/test/docs-validation.test.mjs` that used
  `new URL(..., import.meta.url).pathname` or interpolated `argv[1]` into a
  `file://` URL, both of which yield `/C:/...` on Windows.
- The generated Tailwind v3 config nested `extend` at six spaces and left its
  closing braces misaligned.
- Removed the floating `@penpot/mcp` version tag from the local-server
  instructions in `connection-setup/references/troubleshooting.md`, and replaced
  the `MCP_VERSION_REQUIRED` placeholders that were rendering as broken prose in
  `README.md` and `evals/README.md` with plain instructions to pin an exact
  version.
- `.agents/` is now ignored rather than half-tracked.

### Evaluation
- Declarative T01–T13 catalog with hash-checked legacy migration, closed semantic
  verifiers, JSONL v2 results, retries, snapshots and cautious Wilson statistics.
- No live Penpot, MCP, or T09 result is implied. Those claims remain
  `live-pending`/`not-verified` unless a real manifest is supplied, and
  `evals/README.md` states plainly that no live run has been recorded.

## [0.1.0] - 2026-10-20

### Added
- Agent Plugins v1.0.0 compliant `plugin.json` and `mcp.json` targeting Penpot's
  official remote/hosted MCP server.
- `connection-setup` skill and `references/troubleshooting.md` covering Penpot
  MCP key generation, browser plugin connection, and tab-suspension handling.
- `read-inspect` skill for page hierarchy discovery
  (`penpotUtils.shapeStructure`), component/color/typography inspection, design
  token discovery (`penpotUtils.tokenOverview`), and visual checks via
  `export_shape`.
- `create-modify` skill and `references/design-defaults.md` with verified Penpot
  Plugin API rules (`board.addFlexLayout` versus `penpotUtils.addFlexLayout`,
  immutable `fills`/`strokes`/`shadows` arrays, `shapesColors` / `replaceColor`,
  and async `growType` / `applyToken` behavior).
- `asset-and-token-sync` skill enabling local-to-remote SVG import
  (`penpot.createShapeFromSvg`), public HTTPS image import
  (`penpot.uploadMediaUrl`), local raster upload (`penpotUtils.importImage` /
  `penpot.uploadMediaData`), and bidirectional design token sync
  (`penpot.library.local.tokens`).
- `design-to-code` skill for extracting CSS (`penpot.generateStyle`), webfonts
  (`penpot.generateFontFaces`), and HTML/SVG markup (`penpot.generateMarkup`).
- `scripts/tokens-to-css.mjs`, `scripts/css-to-tokens.mjs`,
  `scripts/prepare-asset.mjs`, `scripts/runtime-helpers.mjs` and
  `scripts/eval-harness.mjs`.
- Third-party license attributions in `NOTICE` (`github/awesome-copilot` MIT and
  `penpot/penpot` MPL-2.0).
