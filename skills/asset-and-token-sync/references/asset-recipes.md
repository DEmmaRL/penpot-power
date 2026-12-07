# Asset and token recipes

How to move local files into Penpot, and how to move tokens in both directions.

In remote (hosted) MCP mode the standalone `import_image` MCP tool is not
registered, because the cloud server has no access to your filesystem. The Plugin
API covers the gap inside `execute_code`: `penpot.createShapeFromSvg`,
`penpot.uploadMediaUrl`, `penpot.uploadMediaData` and `penpotUtils.importImage`.

## Anti-patterns

- **Never chunk base64 or SVG markup across calls.** Tool arguments accept large
  payloads. Splitting markup, or staging pieces in `storage`, degrades the
  WebSocket transport, burns context, and drops connections in live sessions.
- **Never use `uploadMediaUrl` for SVGs.** It rasterizes the vector into a flat
  image fill and discards layers, strokes and editable paths. Use
  `penpot.createShapeFromSvg`.
- **Never point `uploadMediaUrl` at a local or private address.** It is fetched by
  the Penpot **backend**, not by your browser or shell, and the backend rejects
  `localhost`, `127.0.0.1`, `host.docker.internal` and private subnets with
  `:ssrf-blocked-target`. This holds on local Docker too. Never start a temporary
  local HTTP server to feed it.
- **Never call `fetch()` inside `execute_code`.** The plugin Web Worker sandbox
  disallows arbitrary network requests.
- **Never base64 a raster over 15 KB.** Use a public HTTPS URL or the local MCP
  server instead.

## Which method to use

| Asset | Method |
| --- | --- |
| Local `.svg` of any size | `node scripts/prepare-asset.mjs <file.svg>`, then run the emitted `penpot.createShapeFromSvg(...)` in one call |
| Raster already on public HTTPS, any size | `await penpot.uploadMediaUrl(name, rawUrl)`; costs zero base64 tokens |
| Local raster ≤ 15 KB | `node scripts/prepare-asset.mjs <file.png> --x=100 --y=100 --width=64`, then run the emitted `penpotUtils.importImage(...)` |
| Local raster > 15 KB | Host it on public HTTPS and use `uploadMediaUrl`, or switch to the local MCP server for `import_image`. On macOS only, `--downscale` emits a low-resolution preview |

## `scripts/prepare-asset.mjs`

Use it instead of shell pipelines; it removes the macOS `sips` and BSD-versus-GNU
`base64` differences.

```bash
# SVG: strict validation, then execute_code JS
node scripts/prepare-asset.mjs assets/icon.svg --name="Brand Icon" --width=24 --height=24

# Small raster: size check, binary header dimensions, then execute_code JS
node scripts/prepare-asset.mjs assets/dot.png --name="Dot" --x=100 --y=100 --width=64

# Metadata only
node scripts/prepare-asset.mjs assets/dot.png --json
```

SVG validation is strict by default and rejects DOCTYPE and entities, elements
outside a known-safe set, event handler attributes, `style` and `src`, and any
`url()`, `data:`, `javascript:` or `file:` reference.

External `<image href="https://...">` references need two separate opt-ins:
`--allow-remote-images` to accept them in the markup at all, and
`--approve-remote-images` to actually emit
`penpot.createShapeFromSvgWithImages(...)`. Without the second flag the result
comes back as `remote_reference_requires_live_review`. URL checking here is
syntactic only. It does not guarantee SSRF safety, and says nothing about DNS,
redirects or runtime behavior.

## `penpotUtils.importImage` signature

```ts
penpotUtils.importImage(
  base64: string,    // raw base64, WITHOUT the "data:image/...;base64," prefix
  mimeType: string,  // "image/png" | "image/jpeg" | "image/webp" | "image/gif"
  name: string,      // shape and media name
  x?: number,
  y?: number,
  width?: number,    // auto-scales height when height is omitted
  height?: number    // auto-scales width when width is omitted
): Promise<Rectangle>
```

Pass `width` and leave `height` undefined to preserve the aspect ratio.

## Public HTTPS upload

```javascript
if (!penpot.currentPage) return { status: "no_page" };
const imgData = await penpot.uploadMediaUrl("logo.png", "https://<host>/<path>/logo.png");
const rect = penpot.createRectangle();
rect.name = imgData.name;
rect.resize(imgData.width, imgData.height);
rect.fills = [{ fillOpacity: 1, fillImage: imgData }];
return { id: rect.id, width: rect.width, height: rect.height, imageId: imgData.id };
```

For a repository file, confirm it is pushed (`git remote get-url origin`, branch,
`git status`) before building the raw URL, and fall back to a hosted copy when the
repository is private.

## Tokens: repository into Penpot

```bash
# Emit a ready-to-run execute_code snippet from CSS or DTCG JSON
node scripts/css-to-tokens.mjs tokens.css --penpot-js --set-name="Project Tokens"

# Or convert CSS into W3C DTCG JSON first
node scripts/css-to-tokens.mjs tokens.css tokens.json --dtcg

# Validate without writing anything
node scripts/css-to-tokens.mjs tokens.css --check --dtcg
```

`--check` exits 0 when valid, 2 on bad usage, 3 on unreadable or unparseable input,
4 on a semantic error, and 5 on a leaf/branch collision.

The generated script upserts into `penpot.library.local.tokens`, activates the set,
removes stale tokens that collide with an incoming prefix, and rewrites existing
aliases that pointed at a renamed token.

## Tokens: Penpot into the repository

Both exporters live in `scripts/runtime-helpers.mjs`. Install once, then call them:

```bash
node scripts/runtime-helpers.mjs --call=dtcg   # W3C DTCG shape
node scripts/runtime-helpers.mjs --call=sets   # full { sets: [...] } catalog
```

```javascript
return storage.helpers.exportTokensDtcg();     // active sets, $value/$type/$extensions
return storage.helpers.exportTokensRawSets();  // every set, active flag, grouped by type
```

Use the DTCG form for Style Dictionary and Tokens Studio compatibility. Use the raw
`sets` form for multi-set backups and for evaluation task T10, which requires a
top-level `sets` array.

Tokens are grouped under `tokensByType`. A live check on Penpot 2.18.3 observed it as
an array of `[type, tokens]` tuples, and observed each token carrying `type`, `value`
(the raw value, for example `{color.primary}`), `resolvedValue`, and
`resolvedValueString`. The object form (`{ type, tokens }`) was not observed, but the
helpers accept both forms and prefer `value`, then `resolvedValueString`, then
`resolvedValue`. Earlier notes claiming `resolvedValue` and `Token.type` do not exist
were wrong for this version.

Then compile to code:

```bash
node scripts/tokens-to-css.mjs tokens.json tokens.css
node scripts/tokens-to-css.mjs tokens.json theme.css --theme
node scripts/tokens-to-css.mjs tokens.json tailwind.tokens.js --tailwind
```

## Privacy

Only read and upload files the user explicitly asked you to send. Never read or
transmit unrelated files, credentials or `.env` data. Keep keys, Authorization
values, complete URLs and generated `execute_code` bodies out of reports. Temporary
previews go in `$TMPDIR` and are deleted once the upload completes.

---

*Adapted from the [penpot/penpot MCP docs](https://github.com/penpot/penpot/blob/main/mcp/README.md)
(MPL-2.0). See [NOTICE](../../../NOTICE).*

## Evidence boundary

Asset and token compiler checks are `local-test`. Uploads, Plugin API
compatibility, remote redirects and SSRF behavior are `live-required` and remain
`live-pending`/`not-verified` until an approved fixture and manifest exist.
