# Worked example: tokens into code

Every file here except `penpot-tokens.json` is generated. `npm test` regenerates
them and fails if the committed bytes differ, so this directory doubles as the
regression suite for the determinism claim.

## Source

`penpot-tokens.json` is a W3C DTCG token export of the kind
`storage.helpers.exportTokensDtcg()` produces from a Penpot file: `$value`,
`$type`, and `$extensions["app.penpot"].type` to preserve the Penpot subtype
(`spacing`, `borderRadius`, `fontSizes`) that plain DTCG `dimension` loses.

## Regenerate

```bash
node scripts/tokens-to-css.mjs examples/penpot-tokens.json examples/tokens.css
node scripts/tokens-to-css.mjs examples/penpot-tokens.json examples/theme.css --theme
node scripts/tokens-to-css.mjs examples/penpot-tokens.json examples/tailwind.tokens.cjs --tailwind
node scripts/css-to-tokens.mjs examples/tokens.css examples/roundtrip.dtcg.json --dtcg
```

## Outputs

| File | What it shows |
| --- | --- |
| `tokens.css` | CSS custom properties in `:root`, sorted for stable diffs |
| `theme.css` | Tailwind v4 `@theme` block with namespaces normalized |
| `tailwind.tokens.cjs` | Tailwind v3 config module, aliases resolved to literals |
| `roundtrip.dtcg.json` | `tokens.css` compiled back to DTCG |

The Tailwind v3 example uses `.cjs` because the emitted module uses
`module.exports` and this repository is `"type": "module"`. In a CommonJS
project, `tailwind.config.js` is the usual name.

## What the example is chosen to demonstrate

**Namespace normalization.** `font.family.body` becomes `--font-family-body` in
plain CSS but `--font-body` in `@theme`, and `font.size.body` becomes
`--font-size-body` versus `--text-body`. Tailwind v4 reads meaning from the
namespace, so the same token compiles to a different property name per target.

**Aliases survive as references.** `color.brand.hover` is `{color.brand.primary}`
in the source. It compiles to `var(--color-brand-primary)` in CSS, keeping the
indirection, and to the literal `#2563EB` in the Tailwind v3 config, where a
config value cannot hold a CSS variable reference.

**Leaf and branch names round-trip.** `color.surface.base` has a sibling,
`color.surface.subtle`, so it compiles to `--color-surface` rather than
`--color-surface-base`. Reversing it restores `color.surface.base` and records
`$extensions["app.penpot"].originalName` so the rename is traceable instead of
silent. This is the collision case that `--check` reports as exit code 5 when it
cannot be resolved.

**Types with no CSS form are reported, not dropped.** `opacity.disabled` is a
DTCG `number`. It reaches `tokens.css` as `--opacity-disabled`, and the Tailwind
v3 compiler skips it and says so on stderr:

```
Wrote 28 Tailwind tokens to examples/tailwind.tokens.cjs.
Skipped 1 token(s):
  - opacity.disabled (number)
```

**Deterministic ordering.** Output is sorted by property name, so a token change
produces a minimal diff rather than a reshuffled file.

## Validate without writing

```bash
node scripts/tokens-to-css.mjs --check examples/penpot-tokens.json
```

Exit codes: 0 valid, 2 usage, 3 unreadable or unparseable input, 4 semantic
error (unknown type, bad dimension unit, missing or cyclic alias), 5 leaf/branch
or duplicate-name collision.

## Evidence boundary

These compilers are `local-test`: they run offline with no credentials and no
Penpot connection. Producing the source export from a real file needs a live
session, which is `live-required` and remains `live-pending`/`not-verified` here.
