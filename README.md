# Penpot Power for Kiro

A [Kiro power](https://kiro.dev/docs/powers/) that gives your agent on-demand
expertise and deterministic CLI tools for working with [Penpot](https://penpot.app/),
the open-source design and prototyping platform.

It wraps the **official hosted Penpot MCP server** and bundles specialized skills
and zero-dependency Node.js utilities for connecting to live design files,
inspecting hierarchy, auditing token and WCAG accessibility compliance, creating
responsive Flex/Grid boards and components, syncing local workspace assets
(SVGs, PNGs, bidirectional design tokens), and generating implementation-oriented
code with explicit live verification boundaries.

Built on the [Agent Plugins v1.0.0](https://agent-plugins.org/) specification.

---

## Features and bundled skills

Mention Penpot in your prompt (for example, *"inspect my Penpot file"*,
*"create a login screen in Penpot"*, *"upload `assets/logo.svg` to Penpot"*, or
*"turn this Penpot board into a React component"*) and Kiro activates the power,
loading only the relevant skill and tools:

| Skill | Purpose |
| --- | --- |
| `connection-setup` | Live canvas healthcheck probe, diagnostic decision tree, and recovery protocols for suspended browser tabs and disconnected plugins. |
| `read-inspect` | Explores pages, audits token and accessibility compliance (bound-token tracking, 4px/8px grid checks, WCAG AA contrast, 24×24 touch targets), walks the shape tree, and exports previews. |
| `create-modify` | Builds and updates boards, typography, library components (`createComponent` / `instance()`), prototyping flows (`addInteraction`), and responsive Flex/Grid layouts, plus bulk color replacement (`penpot.replaceColor`). |
| `asset-and-token-sync` | Sends local repository assets (`.svg` vectors, raster images) into Penpot via `scripts/prepare-asset.mjs`, and syncs design tokens bidirectionally in W3C DTCG format or raw sets. |
| `design-to-code` | Extracts CSS, `@font-face` rules, and HTML/SVG markup, coupled with the deterministic token compilers. |

Each skill body stays short so activating it is cheap. The detailed API rules sit
in `references/` files that load only when the skill needs them:

| Reference | Contents |
| --- | --- |
| `create-modify/references/plugin-api-rules.md` | The Plugin API behavior that causes most failed writes, plus grid, component and interaction patterns. |
| `create-modify/references/design-defaults.md` | Fallback scales and review checklists for files with no design system. |
| `read-inspect/references/inspection-recipes.md` | Read-only hierarchy, query, discovery and audit recipes. |
| `asset-and-token-sync/references/asset-recipes.md` | Asset method decision tree, anti-patterns, and token commands. |
| `design-to-code/references/extraction-recipes.md` | Generator signatures, icon handling, and fidelity checks. |
| `connection-setup/references/troubleshooting.md` | Key handling, remote versus local, and recovery detail. |

---

## Deterministic CLI scripts (`scripts/`)

All scripts run on Node.js ≥ 18 with **zero external npm dependencies** and are
covered by the unit tests in `scripts/test/` (`npm test`):

| Script | Purpose |
| --- | --- |
| `tokens-to-css.mjs` | Forward compiler: W3C DTCG (`$value`, `$type`) or Penpot `sets` exports into `:root` custom properties, Tailwind v4 `@theme` blocks, or a Tailwind v3 JS config (`--tailwind`). |
| `css-to-tokens.mjs` | Reverse compiler: `:root` / `@theme` CSS or DTCG JSON into W3C DTCG JSON (`--dtcg`) or a ready-to-run `execute_code` script (`--penpot-js`) that populates `penpot.library.local.tokens`. |
| `prepare-asset.mjs` | Cross-platform asset bridge: strict SVG validation, PNG/JPEG/WebP/GIF header parsing with no native dependencies, the 15 KB inline ceiling, and ready-to-run `execute_code` snippets. |
| `runtime-helpers.mjs` | Generates the `storage.helpers` suite for `execute_code` (`healthcheck`, `nextBoardPosition`, `contrastRatio`, `auditPage`, `exportTokensDtcg`, `exportTokensRawSets`). |
| `eval-harness.mjs` | Evaluation CLI: fixture resets, task verifiers, and Wilson 95% interval statistics over JSONL v2 results. |
| `validate-repo.mjs` | Local contract gate: JSON validity, zero runtime dependencies, manifest version agreement, task catalog, evidence vocabulary, resolvable doc links, and a source line-length limit. |

See [`examples/`](examples/README.md) for a committed token export with its three
compiled outputs and a reverse-compiled round trip. `npm test` regenerates them
and fails if the bytes differ, so the determinism claim has a test behind it.

---

## What this power adds over raw MCP

A common question is: *"Why use this power if Penpot already provides an MCP server?"*

1. **Bidirectional W3C DTCG token compilers.** Standardized on the official
   Design Tokens Community Group format (`$value`, `$type`, `$extensions`).
   Converts token exports into CSS variables, Tailwind v4 `@theme` blocks, or
   Tailwind v3 configuration deterministically, and reverse-compiles project CSS
   back into Penpot's token catalog without LLM transcription errors.
2. **Headless token, grid and accessibility audit.** Scans boards for bound
   versus unbound tokens (`shape.tokens`), off-system fill and stroke colors,
   off-scale font sizes, off-grid flex spacing, WCAG AA text contrast, and
   interactive targets under 24×24 px before generating code.
3. **Cross-platform asset bridge.** Parses PNG/JPEG/WebP/GIF headers and
   validates SVGs in pure Node.js, guarding the 15 KB inline payload boundary.
4. **Connection and tab-suspension recovery.** Hosted MCP sessions drop when the
   browser suspends the background tab. `connection-setup` runs a diagnostic
   probe and gives step-by-step recovery instructions instead of leaving the
   agent stuck on an opaque socket error.
5. **Hardened API guardrails.** Encodes non-obvious Penpot Plugin API rules that
   the MCP tool descriptions do not state: read-only `width`/`height` (assigning
   throws), `growType` resetting on `resize()`, which flex call preserves child
   ordering (checked live: `board.addFlexLayout()` on a populated board reversed
   three children, `penpotUtils.addFlexLayout` kept them in order), and 1-based
   CSS Grid cell placement. These live in
   [`plugin-api-rules.md`](skills/create-modify/references/plugin-api-rules.md).

## Requirements

- **Kiro IDE** with Powers and MCP support.
- **A Penpot account** (`design.penpot.app` or a self-hosted instance) with
  **MCP Server** enabled under **Your account → Integrations → MCP Server** and a
  generated **MCP key** (`userToken`).
- **Node.js ≥ 18** in your `PATH`. The default MCP configuration connects
  natively over Streamable HTTP.
- A vision-capable model is recommended so the agent can inspect `export_shape`
  previews.

---

## Installation

### From GitHub

1. In Kiro IDE, open the **Powers** panel → **Add Custom Power** → **Import
   power from GitHub**.
2. Paste the repository URL:
   ```text
   https://github.com/DEmmaRL/penpot-power
   ```

### From a local folder

1. Clone this repository:
   ```bash
   git clone https://github.com/DEmmaRL/penpot-power.git
   ```
2. In Kiro IDE, open **Powers → Add Custom Power → Import power from a folder**
   and select the cloned directory.

---

## Configuration and connecting to a Penpot file

### 1. Enable MCP in Penpot
1. Go to **Your account → Integrations → MCP Server** and toggle it **on**.
2. Generate an **MCP key** (`userToken`). Save it securely; it is displayed once.

### 2. Add the Penpot MCP server to Kiro
This power ships **no MCP server of its own**: its `mcp.json` is deliberately empty.
The Agent Plugins specification forbids placeholders in a server `url` and forbids
credentials inside a package, and Penpot's endpoint needs your key in the URL
(`?userToken=...`). A package that tried gets both servers skipped, which is what Kiro
reported as "the MCP server configuration is not valid" for the earlier versions.

Add the server to your **user-level** Kiro configuration instead. It stays on your
machine, outside version control:

1. Open the Command Palette (**Cmd+Shift+P**) and run **Kiro: Open user MCP config
   (JSON)**. That is `~/.kiro/settings/mcp.json`.
2. Add the server, using the URL exactly as Penpot shows it under **Integrations →
   MCP Server**:
   ```json
   {
     "mcpServers": {
       "penpot": {
         "url": "https://design.penpot.app/mcp/stream?userToken=YOUR_KEY"
       }
     }
   }
   ```
3. Save. Kiro reconnects when the file is saved.

Notes:
- **Local Docker or self-hosted:** use that instance's URL, for example
  `http://penpot.localhost/mcp/stream?userToken=YOUR_KEY`.
- **The server name is the tool prefix.** Named `penpot`, the tools appear as
  `penpot:execute_code`. If you use two instances, give them two names.
- **Put the key literally in this file.** Kiro documents `${VAR}` expansion for `env`
  and `headers`, not for `url`, so do not rely on a placeholder inside the URL.
- **Never commit that file.** If the key leaks, regenerate it in Penpot, which revokes
  the old one.
- **Fallback (stdio proxy):** if your client does not support native Streamable HTTP,
  use the `mcp-remote` proxy, pinned to an exact version you have verified. That form
  passes the URL, key included, as a command-line argument, which can be visible in the
  local process table.

### 3. Connect the in-file plugin
1. Open your target design file in Penpot.
2. In the top menu, select **File → MCP Server → Connect**.
3. Keep that browser tab active while working. MCP always targets the
   **currently focused page** in the **active connected tab**.

---

## Example prompts

- **Inspect and audit:** *"Give me a high-level overview of the current Penpot page and run a full token compliance and WCAG contrast audit."*
- **Create UI:** *"Create a mobile login board (375×812) next to the existing boards using our file's primary brand color and an 8px spacing grid."*
- **Send local assets:** *"Import `assets/logo.svg` as a vector group and place it in the header of the main board."*
- **Sync design tokens:** *"Export all active token sets from this Penpot file into `tokens.css` and `theme.css`, or import our repo's `tokens.css` into Penpot."*
- **Design to code:** *"Extract the CSS, font faces, and HTML structure for `DashboardCard` and build a matching React + Tailwind component."*

---

## Remote versus local MCP server

This power connects to Penpot's **remote (hosted) MCP server**, which requires no
local daemon.

The remote server has no access to your filesystem, so the standalone
`import_image` MCP tool is only registered on local servers. The
**`asset-and-token-sync`** skill and `scripts/prepare-asset.mjs` bridge that gap
through the Plugin API inside `execute_code`:

- **SVGs:** validated and created via `penpot.createShapeFromSvg(svgString)`.
- **Public HTTPS images (any size):** imported at full resolution via
  `await penpot.uploadMediaUrl(name, url)`.
- **Small local rasters (≤ 15 KB):** validated, header-parsed, and uploaded via
  `await penpotUtils.importImage(base64, mimeType, name, x, y, width, height)`.

For larger local images, host them on public HTTPS or use the local MCP server
with `import_image`.

If you prefer running the local Penpot MCP daemon, pin it to an exact version
before a live run rather than tracking a floating tag, so a server upgrade cannot
change behavior mid-session. See the
[Penpot MCP Help Center](https://help.penpot.app/mcp/) and the
[penpot/penpot MCP README](https://github.com/penpot/penpot/blob/main/mcp/README.md).
For a multi-client skill collection maintained by the Penpot team, see
[penpot/penpot-ai-kit](https://github.com/penpot/penpot-ai-kit).

---

## Repository structure

```text
penpot-power/
├── plugin.json                 # Agent Plugins v1.0.0 manifest
├── mcp.json                    # Intentionally empty; see "Add the Penpot MCP server to Kiro"
├── package.json                # Zero-dependency scripts and test runner
├── README.md                   # This file
├── CHANGELOG.md                # Release history
├── LICENSE                     # MIT License
├── NOTICE                      # Third-party attributions (MIT, MPL-2.0)
├── .github/workflows/ci.yml    # npm test, validate, smoke on Linux/macOS/Windows
├── examples/                   # Committed token example, verified by golden tests
│   ├── README.md
│   ├── penpot-tokens.json      # DTCG source
│   ├── tokens.css              # generated :root
│   ├── theme.css               # generated @theme
│   ├── tailwind.tokens.cjs     # generated Tailwind v3 config
│   └── roundtrip.dtcg.json     # tokens.css compiled back to DTCG
├── scripts/
│   ├── tokens-to-css.mjs       # Forward compiler
│   ├── css-to-tokens.mjs       # Reverse compiler
│   ├── token-validation.mjs    # Shared token contract and exit codes
│   ├── prepare-asset.mjs       # SVG and raster bridge
│   ├── runtime-helpers.mjs     # storage.helpers suite for execute_code
│   ├── eval-harness.mjs        # Evaluation CLI
│   ├── build-examples.mjs      # Regenerates examples/
│   ├── mcp-config.mjs          # Agent Plugins rules for mcp.json (no placeholders or secrets)
│   ├── validate-repo.mjs       # Local contract gate
│   ├── smoke-clis.mjs          # Local CLI exit-code checks
│   └── test/                   # Unit and contract tests
├── evals/                      # Power versus direct MCP evaluation suite
│   ├── README.md               # Protocol, status and known biases
│   ├── tasks.json              # 13 tasks including two controls
│   ├── task-catalog.mjs        # Closed verifier contracts
│   ├── schedule.mjs            # Seeded, reproducible run order
│   ├── arms.mjs                # Registered arms and pooling groups
│   ├── schema.mjs              # Manifest, row, snapshot and task contracts
│   ├── results.mjs             # JSONL v2 reader
│   ├── stats.mjs               # Denominators, Wilson intervals, pairing
│   └── verifiers/              # Assertions, Penpot contracts, shell checks
└── skills/
    ├── connection-setup/       # SKILL.md + references/
    ├── read-inspect/
    ├── create-modify/
    ├── asset-and-token-sync/
    └── design-to-code/
```

---

## Evaluation evidence and positioning

The harness is `local-test`: it validates declarations, fixtures, schedules and
result files without credentials or network access. The arms (`direct-mcp` and
`mcp-power`), Plugin API compatibility, T09 and any causal comparison are
`live-required` and remain `live-pending`/`not-verified` until a real sanitized
manifest records them. **No A/B evaluation run has been recorded.** A one-time set
of Plugin API spot checks on Penpot 2.18.3 is in
[`evals/LIVE-CHECKS.md`](evals/LIVE-CHECKS.md); it confirms the API surface the
skills depend on and corrects three claims that turned out to be wrong. Unavailable arms are
excluded from pass-rate denominators, never converted into failures or passes.

Results use JSONL v2 with manifest, provenance, pairing, retry and snapshot
metadata. `npm run validate` and `npm run smoke` are local-only.

[`evals/RUNBOOK.md`](evals/RUNBOOK.md) is the procedure for producing that first
live evidence. Its first step probes whether the Plugin API members every skill
depends on actually exist with the expected shapes, which is the most valuable
single check available here.

Use the official [Penpot MCP](https://help.penpot.app/mcp/),
[Penpot AI Kit](https://github.com/penpot/penpot-ai-kit), or
[penpot-export](https://github.com/penpot/penpot-export) directly when they fit
the task. This power adds local guardrails and workflow contracts rather than
replacing them. See [`evals/README.md`](evals/README.md) for the protocol and the
known biases.

## Privacy and security

- **No telemetry:** this power collects no analytics or user data.
- **Credential safety:** never commit your MCP key (`userToken`) or paste it into
  shared chats. If a key is exposed, regenerate it under **Your account →
  Integrations → MCP Server**, which revokes the previous one.
- **Process visibility:** the default configuration uses native
  `streamable-http`, so the key is not passed as a command-line argument. The
  `mcp-remote` fallback does pass it as an argument, which may be visible in the
  local process table on multi-user machines.
- **Live file edits:** connected MCP sessions can modify the focused Penpot page.
  Keep Kiro's tool approval prompts enabled for `execute_code`.
- **SSRF:** `penpot.uploadMediaUrl` is fetched by the Penpot backend, which
  rejects private and loopback targets. URL checks in `prepare-asset.mjs` are
  syntactic only and do not guarantee SSRF safety.
- See Penpot's [Privacy Policy](https://penpot.app/privacy-policy) for how the
  hosted service processes data.

---

## Support

- **Issues and questions:** [github.com/DEmmaRL/penpot-power/issues](https://github.com/DEmmaRL/penpot-power/issues).
- **Penpot MCP documentation:** [help.penpot.app/mcp](https://help.penpot.app/mcp/)
  and the [Penpot Community](https://community.penpot.app/).

---

## Credits and license

Licensed under the [MIT License](LICENSE).

This power builds upon and adapts material from:
- **[github/awesome-copilot](https://github.com/github/awesome-copilot)**
  (`penpot-uiux-design` skill, MIT License) — design-system discovery patterns,
  default tokens, and review checklists.
- **[penpot/penpot](https://github.com/penpot/penpot)** (MPL-2.0) — the official
  Penpot MCP server and Plugin API documentation.

Full third-party notices and license texts are in [NOTICE](NOTICE).
"Penpot" is a trademark of Kaleidos Open Source S.L. "Kiro" is a trademark of
Amazon. This project is an independent community power and is not affiliated with
or endorsed by Kaleidos or Amazon.
