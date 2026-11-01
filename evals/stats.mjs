// Aggregation for JSONL v2 result rows.
//
// Denominators are deliberately separate: every attempt is counted for
// visibility, but only the canonical attempt of a scheduled run enters
// includedN, pass/fail and the Wilson interval. Unavailable arms are excluded
// from denominators rather than scored as failures.
import { canonicalize, canonicalHash } from "./canonical-json.mjs";
import { readResults, selectCanonicalAttempts } from "./results.mjs";

const Z_95 = 1.959963984540054;

function wilson(successes, total, z = Z_95) {
  if (!total) return { successes: 0, total: 0, rate: 0, lower: 0, upper: 0 };
  const p = successes / total;
  const z2 = z * z;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denominator;
  const percent = n => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 10;
  return { successes, total, rate: percent(p), lower: percent(center - half), upper: percent(center + half) };
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return Number((sorted[low] + (sorted[high] - sorted[low]) * (index - low)).toFixed(3));
}

function scheduleRows(options) {
  return options.schedule?.rows || options.scheduleRows || options.manifest?.schedule?.rows || [];
}

/**
 * Scheduled runs come from an explicit schedule when one is supplied, then from
 * a manifest's task/arm/repetition product, and only otherwise fall back to the
 * observed rows. The fallback makes scheduledN equal attemptN, which hides
 * missing runs, so prefer passing a schedule.
 */
function expectedSchedule(options, allRows) {
  const rows = scheduleRows(options);
  if (rows.length) return rows;

  const manifest = options.manifest;
  const hasProduct =
    Number.isInteger(manifest?.repetitions) && Array.isArray(manifest?.tasks) && Array.isArray(manifest?.arms);
  if (!hasProduct) return allRows;

  const idOf = value => (typeof value === "string" ? value : value.id);
  return manifest.tasks.flatMap(task =>
    manifest.arms.flatMap(arm =>
      Array.from({ length: manifest.repetitions }, () => ({ taskId: idOf(task), arm: idOf(arm) }))
    )
  );
}

function hasDiagnostic(row) {
  return Boolean(row.reason || row.error || row.errors?.length || row.callErrors?.length || row.diagnostics?.length);
}

function counts(canonicalRows, allRows = canonicalRows, scheduledN = allRows.length) {
  const output = {
    scheduledN,
    attemptN: allRows.length,
    retryN: allRows.filter(row => row.retryOf).length,
    includedN: 0,
    passN: 0,
    failN: 0,
    unavailableN: 0,
    skippedN: 0,
    excludedN: 0,
    invalidN: 0,
    interventionN: 0,
    errorN: 0,
    diagnosticN: 0,
    callsN: 0
  };

  for (const row of allRows) {
    if (row.status === "unavailable") output.unavailableN++;
    else if (row.status === "skipped") output.skippedN++;
    else if (row.status === "excluded") output.excludedN++;
    else if (row.status === "invalid") output.invalidN++;

    if (row.intervention === true || row.intervention === "yes") output.interventionN++;
    if (row.error || row.errors?.length || row.callErrors?.length) output.errorN++;
    if (hasDiagnostic(row)) output.diagnosticN++;
    output.callsN += Number(row.executeCodeCalls || row.execute_code_calls || row.calls || 0) || 0;
  }

  for (const row of canonicalRows) {
    if (row.status === "pass") {
      output.passN++;
      output.includedN++;
    } else if (row.status === "fail") {
      output.failN++;
      output.includedN++;
    }
  }

  return { ...output, wilson95: wilson(output.passN, output.includedN) };
}

const PROVENANCE_FIELDS = [
  "arm",
  "family",
  "server",
  "poolingGroup",
  "pluginApiContract",
  "client",
  "model",
  "commit",
  "live"
];

/**
 * Two rows may only be paired when everything except the arm matches: task,
 * fixture, prompt, protocol, pooling group and full provenance. A missing or
 * partial provenance block returns null, which drops the row from pairing
 * instead of silently comparing across different conditions.
 */
function pairingIdentity(row) {
  const provenance = row.provenance;
  const identified =
    row.pairId &&
    row.taskId &&
    row.fixtureManifestHash &&
    row.protocol != null &&
    (row.prompt || row.promptHash) &&
    provenance &&
    typeof provenance === "object" &&
    !Array.isArray(provenance);
  if (!identified) return null;
  if (PROVENANCE_FIELDS.some(field => !Object.prototype.hasOwnProperty.call(provenance, field))) return null;
  if (typeof provenance.live !== "boolean") return null;

  const poolingGroup = row.poolingGroup || provenance.poolingGroup;
  if (!poolingGroup || provenance.poolingGroup !== poolingGroup) return null;

  const comparableProvenance = { ...provenance };
  delete comparableProvenance.arm;
  return {
    pairId: row.pairId,
    taskId: row.taskId,
    fixtureManifestHash: row.fixtureManifestHash,
    identityHash: row.promptHash || canonicalHash(row.prompt),
    protocol: row.protocol,
    provenance: comparableProvenance,
    poolingGroup
  };
}

function pairedRows(canonicalRows) {
  const pairMap = new Map();
  for (const row of canonicalRows) {
    if (!["pass", "fail"].includes(row.status)) continue;
    const identity = pairingIdentity(row);
    if (!identity) continue;
    const key = canonicalize(identity);
    if (!pairMap.has(key)) pairMap.set(key, []);
    pairMap.get(key).push(row);
  }

  return [...pairMap.entries()]
    .filter(([, rows]) => rows.length === 2 && rows[0].arm !== rows[1].arm)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, rows]) => ({
      key,
      arms: rows.map(row => row.arm).sort(),
      pass: Object.fromEntries(rows.map(row => [row.arm, row.pass]))
    }));
}

function collectWarnings(canonical, all, arms) {
  const warnings = [];
  if (canonical.length < 30) warnings.push("small_sample");
  if (arms.some(arm => !canonical.some(row => row.arm === arm))) warnings.push("unavailable_arm");
  if (all.some(row => row.status === "unavailable")) warnings.push("unavailable_arm");
  if (all.some(row => row.diagnostics?.includes("incompleteManifest"))) warnings.push("legacy_without_manifest");
  if (all.some(row => row.intervention)) warnings.push("intervention");
  if (all.some(row => row.snapshot?.complete === false || row.diagnostics?.includes("not_collected"))) {
    warnings.push("snapshots_not_collected");
  }
  return [...new Set(warnings)];
}

export function aggregateStats(input, options = {}) {
  const parsed = typeof input === "string" ? readResults(input, options.format || "jsonl") : input;
  const entries = parsed.rows || [];
  const invalid = parsed.invalid || [];
  const all = entries.map(entry => entry.row).filter(Boolean);
  const scheduled = expectedSchedule(options, all);

  // A single unparseable or contract-violating row blocks aggregation outright.
  // Reporting a rate over a partially understood file would be worse than none.
  if (invalid.length) {
    return {
      schemaVersion: 2,
      blocked: true,
      warnings: ["invalid_rows_block_aggregation"],
      denominators: {
        scheduledN: scheduled.length,
        attemptN: all.length,
        includedN: 0,
        invalidN: invalid.length
      },
      byArm: {},
      byCategory: {},
      paired: []
    };
  }

  const canonical = selectCanonicalAttempts(entries);
  const arms = [...new Set([...all.map(row => row.arm), ...scheduled.map(row => row.arm)].filter(Boolean))].sort();
  const scheduledFor = filter => scheduled.filter(filter).length || all.filter(filter).length;

  const byArm = {};
  for (const arm of arms) {
    byArm[arm] = counts(
      canonical.filter(row => row.arm === arm),
      all.filter(row => row.arm === arm),
      scheduledFor(row => row.arm === arm)
    );
  }

  const categoryOf = row => row.category || options.categories?.[row.taskId] || "unknown";
  const categories = [...new Set([...all.map(categoryOf), ...scheduled.map(categoryOf)])].sort();
  const byCategory = {};
  for (const category of categories) {
    byCategory[category] = counts(
      canonical.filter(row => categoryOf(row) === category),
      all.filter(row => categoryOf(row) === category),
      scheduledFor(row => categoryOf(row) === category)
    );
  }

  const durations = canonical.map(row => Number(row.seconds)).filter(Number.isFinite);

  return {
    schemaVersion: 2,
    blocked: false,
    warnings: collectWarnings(canonical, all, arms),
    denominators: counts(canonical, all, scheduled.length),
    byArm,
    byCategory,
    paired: pairedRows(canonical),
    latency: {
      n: durations.length,
      median: percentile(durations, 0.5),
      p25: percentile(durations, 0.25),
      p75: percentile(durations, 0.75)
    },
    claims: { causal: false, superiority: false, reason: "observational data and live-pending arms" }
  };
}

export function formatStatsMarkdown(report) {
  const lines = [
    "# Evaluation statistics (v2)",
    "",
    `Warnings: ${report.warnings?.join(", ") || "none"}`,
    "",
    "| Arm | Scheduled | Attempts | Included | Pass | Fail | Unavailable | Wilson 95% |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | "
  ];

  for (const [arm, stats] of Object.entries(report.byArm || {})) {
    lines.push(
      `| ${arm} | ${stats.scheduledN} | ${stats.attemptN} | ${stats.includedN} | ${stats.passN} | ${stats.failN} | ${stats.unavailableN} | ${stats.wilson95.lower}%–${stats.wilson95.upper}% |`
    );
  }

  lines.push("", "No causal or superiority claim is emitted; unavailable and invalid rows remain visible.");
  return `${lines.join("\n")}\n`;
}
