import { readResults, selectCanonicalAttempts } from "./results.mjs";
const wilson = (successes, total, z = 1.959963984540054) => { if (!total) return { successes: 0, total: 0, rate: 0, lower: 0, upper: 0 }; const p = successes / total; const z2 = z * z; const denom = 1 + z2 / total; const center = (p + z2 / (2 * total)) / denom; const half = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total) / denom; const pct = n => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 10; return { successes, total, rate: pct(p), lower: pct(center - half), upper: pct(center + half) }; };
const percentile = (values, p) => { if (!values.length) return null; const sorted = [...values].sort((a, b) => a - b); const index = (sorted.length - 1) * p; const low = Math.floor(index), high = Math.ceil(index); return Number((sorted[low] + (sorted[high] - sorted[low]) * (index - low)).toFixed(3)); };
function scheduleRows(options) { return options.schedule?.rows || options.scheduleRows || options.manifest?.schedule?.rows || []; }
function expectedSchedule(options, allRows) { const rows = scheduleRows(options); if (rows.length) return rows; const manifest = options.manifest; if (Number.isInteger(manifest?.repetitions) && Array.isArray(manifest?.tasks) && Array.isArray(manifest?.arms)) return manifest.tasks.flatMap(task => manifest.arms.flatMap(arm => Array.from({ length: manifest.repetitions }, () => ({ taskId: typeof task === "string" ? task : task.id, arm: typeof arm === "string" ? arm : arm.id })))); return allRows; }
function counts(canonicalRows, allRows = canonicalRows, scheduledN = allRows.length) {
  const output = { scheduledN, attemptN: allRows.length, includedN: 0, passN: 0, failN: 0, unavailableN: 0, skippedN: 0, excludedN: 0, invalidN: 0, interventionN: 0, errorN: 0, callsN: 0 };
  for (const row of canonicalRows) { if (row.status === "pass") { output.passN++; output.includedN++; } else if (row.status === "fail") { output.failN++; output.includedN++; } else if (row.status === "unavailable") output.unavailableN++; else if (row.status === "skipped") output.skippedN++; else if (row.status === "excluded") output.excludedN++; else output.invalidN++; if (row.intervention === true || row.intervention === "yes") output.interventionN++; if (row.error || row.errors?.length || row.callErrors?.length) output.errorN++; output.callsN += Number(row.executeCodeCalls || row.execute_code_calls || row.calls || 0) || 0; }
  return { ...output, wilson95: wilson(output.passN, output.includedN) };
}
export function aggregateStats(input, options = {}) {
  const parsed = typeof input === "string" ? readResults(input, options.format || "auto") : input;
  const entries = parsed.rows || [], invalid = parsed.invalid || [];
  const all = entries.map(entry => entry.row).filter(Boolean);
  const scheduled = expectedSchedule(options, all);
  if (invalid.length) return { schemaVersion: 2, blocked: true, warnings: ["invalid_rows_block_aggregation"], denominators: { scheduledN: scheduled.length, attemptN: all.length, includedN: 0, invalidN: invalid.length }, byArm: {}, byCategory: {}, paired: [] };
  const canonical = selectCanonicalAttempts(entries);
  const arms = [...new Set([...all.map(row => row.arm), ...scheduled.map(row => row.arm)].filter(Boolean))].sort();
  const scheduledFor = (filter) => scheduled.filter(filter).length || all.filter(filter).length;
  const byArm = {};
  for (const arm of arms) byArm[arm] = counts(canonical.filter(row => row.arm === arm), all.filter(row => row.arm === arm), scheduledFor(row => row.arm === arm));
  const categoryOf = row => row.category || options.categories?.[row.taskId] || "unknown";
  const categories = [...new Set(canonical.map(categoryOf))].sort();
  const byCategory = {};
  for (const category of categories) byCategory[category] = counts(canonical.filter(row => categoryOf(row) === category), all.filter(row => categoryOf(row) === category), scheduledFor(row => categoryOf(row) === category));
  const durations = canonical.map(row => Number(row.seconds)).filter(Number.isFinite);
  const warnings = [];
  if (canonical.length < 30) warnings.push("small_sample");
  if (arms.some(arm => !canonical.some(row => row.arm === arm))) warnings.push("unavailable_arm");
  if (all.some(row => row.status === "unavailable")) warnings.push("unavailable_arm");
  if (all.some(row => row.diagnostics?.includes("incompleteManifest"))) warnings.push("legacy_without_manifest");
  if (all.some(row => row.intervention)) warnings.push("intervention");
  if (all.some(row => row.snapshot?.complete === false || row.diagnostics?.includes("not_collected"))) warnings.push("snapshots_not_collected");
  const pairMap = new Map();
  for (const row of canonical) if (row.pairId) { const key = `${row.pairId}|${row.taskId}|${row.fixtureManifestHash || ""}|${row.provenance?.commit || ""}|${row.provenance?.poolingGroup || row.poolingGroup || ""}`; if (!pairMap.has(key)) pairMap.set(key, []); pairMap.get(key).push(row); }
  const paired = [...pairMap.entries()].filter(([, rows]) => rows.length === 2 && rows[0].arm !== rows[1].arm).sort(([a], [b]) => a.localeCompare(b)).map(([key, rows]) => ({ key, arms: rows.map(row => row.arm).sort(), pass: Object.fromEntries(rows.map(row => [row.arm, row.pass])) }));
  return { schemaVersion: 2, blocked: false, warnings: [...new Set(warnings)], denominators: counts(canonical, all, scheduled.length), byArm, byCategory, paired, latency: { n: durations.length, median: percentile(durations, .5), p25: percentile(durations, .25), p75: percentile(durations, .75) }, claims: { causal: false, superiority: false, reason: "observational data and live-pending arms" } };
}
export function formatStatsMarkdown(report) { const lines = ["# Evaluation statistics (v2)", "", `Warnings: ${report.warnings?.join(", ") || "none"}`, "", "| Arm | Scheduled | Attempts | Included | Pass | Fail | Unavailable | Wilson 95% |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | "]; for (const [arm, stats] of Object.entries(report.byArm || {})) lines.push(`| ${arm} | ${stats.scheduledN} | ${stats.attemptN} | ${stats.includedN} | ${stats.passN} | ${stats.failN} | ${stats.unavailableN} | ${stats.wilson95.lower}%–${stats.wilson95.upper}% |`); lines.push("", "No causal or superiority claim is emitted; unavailable and invalid rows remain visible."); return `${lines.join("\n")}\n`; }
