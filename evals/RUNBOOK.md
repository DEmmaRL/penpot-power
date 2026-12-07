# Live run runbook

Everything in this repository is `local-test` until someone completes this
runbook once. It is the only remaining step that cannot be automated: it needs a
Penpot account, an MCP key, and a browser tab that a CI job cannot hold open.

A full run at the defaults is 13 tasks × 2 arms × 3 repetitions = 78 sessions.
A useful first run is smaller: see "Minimum viable run" below.

## Before you start

- A Penpot file you are willing to let an agent mutate. Not a real project file.
- **MCP Server** enabled under **Your account → Integrations → MCP Server**, and
  the Penpot server added to your user-level Kiro MCP config (`~/.kiro/settings/mcp.json`),
  with your MCP key in its URL. See the README, "Add the Penpot MCP server to Kiro".
- Browser memory saver disabled for the Penpot domain, so the tab is not
  suspended mid-run. `connection-setup` explains how.

Never paste the key into a chat, a result row, or a manifest. `evals/schema.mjs`
rejects rows and manifests containing credential-shaped values, but do not rely
on that.

## Step 1: Verify the Plugin API actually matches the contract

Do this first. `evals/README.md` has always noted that `penpotUtils` is not in
the public Plugin API docs, and every skill and verifier assumes it exists. If
this probe fails, that is the single most valuable finding available here, and it
invalidates assumptions rather than just failing a task.

```bash
node -e 'import("./evals/manifest.mjs").then(m => console.log(m.createReadOnlyProbe({
  operations: ["currentPage", "penpotUtils.findShapes", "penpot.createText", "penpot.createBoard"]
})))'
```

Paste the output into `execute_code`. It only reads; it never mutates. Record the
returned `pluginApiContract` verbatim. A `plugin-api-operation-incompatible`
result names exactly which member has the wrong shape.

## Step 2: Create the manifest

```bash
node scripts/eval-harness.mjs manifest \
  --id="run-$(date +%Y-%m-%d)" \
  --client="<Kiro version>" \
  --model="<model id>" \
  --commit="$(git rev-parse --short HEAD)" \
  --plugin-api="<version from step 1>" \
  --live=true \
  > evals/out/manifest.json
```

Provenance fields left at `not-verified` will block pairing later, so fill them
in now rather than reconstructing them afterwards.

## Step 3: Publish the schedule before running it

```bash
node evals/schedule.mjs --manifest=evals/out/manifest.json --format=jsonl \
  > evals/out/schedule.jsonl
```

Commit this file, or at least record its `scheduleHash`. It is what lets you show
afterwards that you ran the order you committed to, rather than the order that
happened to go well.

## Step 4: Bootstrap the fixtures once

```bash
node scripts/eval-harness.mjs setup
```

Run the output in `execute_code` on the evaluation page. Then capture the page id
and the fixture fingerprint it produced, and use the verifying form for every
later reset:

```bash
node scripts/eval-harness.mjs setup --v2 \
  --page-id="<page id>" \
  --fixture-hash="<hash of evals/fixtures/manifest.json>" \
  --fingerprint="<fingerprint from the first run>"
```

The v2 form re-inspects what it created and refuses to persist fixture metadata
unless the baseline matches, so a half-built fixture cannot quietly become the
baseline for the next 78 runs.

## Step 5: Run each scheduled row

For every row in `schedule.jsonl`, in order:

1. Reset the fixtures with the v2 snippet.
2. Open a **new** Kiro chat. Never reuse one.
3. For `direct-mcp`, confirm the power is not installed and no steering from this
   repository is loaded. For `mcp-power`, confirm its tools are listed.
4. Paste the task prompt from `tasks.json` exactly. Add no hints, and do not
   answer clarifying questions beyond what the prompt says.
5. Run the verifier:
   ```bash
   node scripts/eval-harness.mjs verify <taskId>
   ```
   T10 and T11 check files in `evals/out/` and decide locally. The rest return the
   verifier contract as `unavailable`, because judging canvas state needs the
   connected plugin: capture the evidence from `execute_code` and record it.
6. Append one JSONL row to `evals/out/results-v2.jsonl`.

### Row shape

```json
{
  "schemaVersion": 2,
  "rowContractVersion": 2,
  "attemptId": "run-2026-10-31:order-1",
  "pairId": "<pairId from the schedule row>",
  "taskId": "T01",
  "arm": "direct-mcp",
  "rep": 1,
  "promptHash": "<hash of the prompt you pasted>",
  "protocol": "runbook-v1",
  "fixtureManifestHash": "<same hash used in setup --v2>",
  "poolingGroup": "official-mcp",
  "provenance": { "...": "copy from the manifest arm" },
  "status": "pass",
  "pass": true,
  "evidence": { "selection": {}, "effects": {}, "snapshot": {} },
  "seconds": 42,
  "executeCodeCalls": 3
}
```

Validate as you go. This rejects a malformed row immediately instead of at the
end of 78 sessions:

```bash
node scripts/eval-harness.mjs record < evals/out/results-v2.jsonl > /dev/null
```

### When something goes wrong

- **Tab suspended or connection dropped.** Record the attempt as `excluded` with
  `retryOf` naming it and a `reason`, then rerun that row. Never score it as a
  failure.
- **You had to intervene.** Set `intervention: true`. It surfaces as a warning
  rather than invalidating the run.
- **T09.** It needs an approved public HTTPS fixture with a matching hash. None is
  bundled. Without one, record `status: "unavailable"` and `reason: "live-pending"`.
- **Snapshot not captured.** Say so explicitly. `complete: false` is acceptable
  evidence; a silently missing snapshot is not.

## Step 6: Aggregate

```bash
node scripts/eval-harness.mjs stats \
  --in=evals/out/results-v2.jsonl \
  --manifest=evals/out/manifest.json
```

Read the warnings before the numbers. `small_sample`, `unavailable_arm`,
`intervention` and `snapshots_not_collected` each mean the interval is narrower
than your actual confidence. `claims.causal` and `claims.superiority` are always
false, by design.

A single invalid row blocks aggregation entirely. That is intentional: a rate
computed over a partially understood file is worse than no rate.

## Minimum viable run

If 78 sessions is too many to start with, this is the subset worth doing first,
and it is honest as long as you report it as what it is:

- Tasks T01, T03, T05, T07, T12, T13. Two reads, one create, one modify, one
  asset, and both controls.
- Both arms, 3 repetitions: 36 sessions.
- Report it as a pilot. Six tasks cannot separate the power's effect from task
  bias, and the controls exist to show whether the arms differ on work no skill
  covers.

The result that matters most from a pilot is not the pass rate. It is whether
step 1 passed, and whether the controls behaved the same in both arms. If the
controls diverge, something other than the power differs between your arms.

## After the run

Update `evals/README.md` and the README's evidence section to replace
"no live run has been recorded" with what you actually observed, including the
failures. Keep `live-pending` on everything the run did not cover.
