# Power versus direct MCP: evaluation protocol

Two arms, differing only in whether this power is installed:

- **`direct-mcp`** — Kiro with only the Penpot MCP server. No power, no skills, no steering from this repository.
- **`mcp-power`** — the same MCP server with penpot-power installed.

Holding the server constant is the point. A comparison against a different MCP
server, or against another skill collection, would attribute a server difference
to the power, so those belong in their own pooling group and are out of scope
until this comparison has real data. See `arms.mjs` for the registered set;
`ARMS` in `schema.mjs` rejects anything else.

Scope at the defaults: 13 tasks × 2 arms × 3 repetitions = **78 sessions**. Each
needs a fresh chat, a fixture reset, and a connected Penpot tab.

## Current status

[`RUNBOOK.md`](RUNBOOK.md) is the step-by-step procedure for producing the first
live evidence, including a 36-session pilot subset if a full run is too much to
start with.

No A/B evaluation run has been recorded. Every arm is `live-pending`, every
Penpot verifier is `live-required`, and `evals/out/` contains no real results. One
set of Plugin API spot checks against Penpot 2.18.3 was run on 2026-12-06 and is
written up in [`LIVE-CHECKS.md`](LIVE-CHECKS.md); it covers API behavior only and
says nothing about the power's effect. The
harness, catalog, schedule, schema and statistics are `local-test`: they are
exercised by `npm test` without credentials or network access.

`npm run validate` and `npm run smoke` are local-only and prove nothing about
live Penpot behavior.

## Files

- `tasks.json` — 13 tasks. T12 and T13 are controls that no skill covers.
- `task-catalog.mjs` — closed verifier contracts and hash-checked v1 migration.
- `schedule.mjs` — seeded run order; identical inputs produce identical bytes.
- `arms.mjs` — registered arms and their pooling groups.
- `schema.mjs` — manifest, result row, snapshot and task contracts.
- `results.mjs` — JSONL v2 reader; every row is validated and redacted.
- `stats.mjs` — denominators, Wilson intervals and pairing.
- `verifiers/` — closed assertions, Penpot contracts, shell artifact checks.
- `fixtures/` — `icon.svg` for T07, `dot.png` (8×8, under 100 bytes) for T08.
- `out/` — generated artifacts. Git-ignored.
- `../scripts/eval-harness.mjs` — the CLI over all of the above.

Results are JSONL v2 only. The CSV adapter was removed: it bypassed row
validation, so it could turn an unchecked log into an apparent pass rate.

## Setup (once)

1. Create the evaluation file in Penpot and connect the plugin
   (**File → MCP Server → Connect**).
2. Bootstrap the fixtures. `node scripts/eval-harness.mjs setup` prints
   `execute_code` JS that creates `EVAL_FIX_Board` (400×300, white, three
   `#FF0000` rectangles), `EVAL_T12_old`, and `Baseline_Screen`.
3. Record the resulting page id and fixture fingerprint, then use
   `node scripts/eval-harness.mjs setup --v2 --page-id=... --fixture-hash=... --fingerprint=...`
   for every later reset. The v2 form re-inspects what it created and refuses to
   persist fixture metadata unless the baseline matches.
4. T09 needs an externally supplied, approved HTTPS fixture with a matching
   hash. None is bundled. Without it, T09 stays `unavailable`.
5. Record the Kiro version, the model, the commit, and the MCP endpoint. These
   become the manifest provenance; results without complete provenance cannot be
   paired.

## Per run

1. Generate the schedule and keep it:
   ```bash
   node evals/schedule.mjs --seed=20261020 --reps=3 --format=jsonl > evals/out/schedule.jsonl
   ```
   The `scheduleHash` in each row lets you prove afterwards that you ran the
   order you published.
2. Reset the fixtures with the v2 setup snippet, or duplicate an untouched copy
   of the file.
3. Open a new Kiro chat for each run. Do not reuse chats.
4. For `direct-mcp`, confirm the power is not installed and no steering from this
   repository is loaded. For `mcp-power`, confirm its tools are listed.
5. Paste the task prompt exactly as written. Add no hints.
6. Run the verifier: `node scripts/eval-harness.mjs verify <taskId>`. T10 and T11
   check files in `evals/out/` and run locally. The rest return the verifier
   contract with `status: "unavailable"`, because judging canvas state needs the
   connected plugin.
7. Append one JSONL row per attempt. A dropped connection is `excluded` with a
   `retryOf` and a reason, never a failure.

## Analysis

```bash
node scripts/eval-harness.mjs stats --in=evals/out/results-v2.jsonl --manifest=<manifest.json>
```

- Every attempt is counted in `attemptN` for visibility. Only the canonical
  attempt of a scheduled run enters `includedN`, pass/fail and the Wilson
  interval.
- Unavailable arms are excluded from denominators. They are never converted into
  failures or passes.
- A single invalid row blocks aggregation outright rather than reporting a rate
  over a partially understood file.
- Pairing requires task, fixture hash, prompt, protocol, pooling group and full
  provenance to match. Anything less is dropped from the paired set.
- `claims.causal` and `claims.superiority` are always false. Small samples,
  intervention and uncollected snapshots surface as warnings.

## Known biases

- **Task bias.** The author wrote both the skills and the tasks, so the tasks may
  favor the skills. Only T12 and T13 are free of this, and two tasks cannot rule
  it out.
- **Model variance.** Runs are not deterministic, which is why repetitions are
  required. Three is the practical floor, not a comfortable sample.
- **Connection instability.** A suspended Penpot tab can hit one arm more than
  the other. Log it, exclude it, and rerun it.
- **Single operator.** One person running every session knows which arm is which.
  The verifiers do not judge free text, which limits the effect but does not
  remove it.

## Positioning

Use the official [Penpot MCP](https://help.penpot.app/mcp/),
[Penpot AI Kit](https://github.com/penpot/penpot-ai-kit), or
[penpot-export](https://github.com/penpot/penpot-export) directly when they fit
the task. This power adds local guardrails and workflow contracts; it is not a
replacement, and no result here is `not-verified` evidence of superiority.
