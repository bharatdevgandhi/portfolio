import pg from "pg";
import { pathToFileURL } from "node:url";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { EXPERIMENT_ID, DAY } from "../server/experiment.mjs";

export const reportSql = `SELECT variant,
  count(*)::int AS exposed,
  count(*) FILTER (WHERE exposed_at <= $2::timestamptz - interval '7 days')::int AS mature,
  count(*) FILTER (WHERE exposed_at <= $2::timestamptz - interval '7 days'
    AND (contact_at IS NOT NULL OR resume_at IS NOT NULL OR explore_at IS NOT NULL))::int AS combined,
  count(*) FILTER (WHERE exposed_at <= $2::timestamptz - interval '7 days' AND contact_at IS NOT NULL)::int AS contact,
  count(*) FILTER (WHERE exposed_at <= $2::timestamptz - interval '7 days' AND resume_at IS NOT NULL)::int AS resume,
  count(*) FILTER (WHERE exposed_at <= $2::timestamptz - interval '7 days' AND explore_at IS NOT NULL)::int AS explore,
  min(exposed_at) AS first_exposure, max(exposed_at) AS latest_exposure
  FROM home_experiment_visitors WHERE experiment=$1 GROUP BY variant ORDER BY variant`;

export function wilson(successes, total) {
  if (!total) return null;
  const z = 1.959964, p = successes / total, denominator = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denominator;
  const margin = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total ** 2)) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}
function erfc(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 1 - Math.sign(x) * erf;
}
export function summarize(rows, health = [], { now = Date.now(), start = process.env.HOME_EXPERIMENT_START } = {}) {
  const empty = variant => ({ variant, exposed: 0, mature: 0, combined: 0, contact: 0, resume: 0, explore: 0 });
  const variants = ["v1", "v2"].map(v => ({ ...empty(v), ...rows.find(r => r.variant === v) }));
  const [a, b] = variants;
  const n = a.exposed + b.exposed;
  const chiSquare = n ? (a.exposed - b.exposed) ** 2 / n : 0;
  const allocationP = n ? erfc(Math.sqrt(chiSquare / 2)) : null;
  const metrics = ["combined", "contact", "resume", "explore"].map(metric => {
    const rateA = a.mature ? a[metric] / a.mature : null;
    const rateB = b.mature ? b[metric] / b.mature : null;
    const ciA = wilson(a[metric], a.mature), ciB = wilson(b[metric], b.mature);
    // Conservative independent Wilson difference bounds. No false precision at n=0.
    return { metric, a: { count: a[metric], rate: rateA, ci95: ciA },
      b: { count: b[metric], rate: rateB, ci95: ciB },
      absoluteDifference: rateA === null || rateB === null ? null : rateB - rateA,
      relativeDifference: rateA && rateB !== null ? rateB / rateA - 1 : null,
      differenceCi95: ciA && ciB ? [ciB[0] - ciA[1], ciB[1] - ciA[0]] : null,
      relativeDifferenceCi95: ciA && ciB && ciA[0] > 0
        ? [ciB[0] / ciA[1] - 1, ciB[1] / ciA[0] - 1] : null };
  });
  const launch = Date.parse(start ?? "");
  const followupComplete = Number.isFinite(launch) && now >= launch + 35 * DAY;
  const sufficient = followupComplete && a.mature >= 1100 && b.mature >= 1100 && allocationP >= 0.001;
  const failures = health.filter(h => ["rate_limited", "collector_errors", "collector_slow"].includes(h.metric))
    .reduce((sum, h) => sum + Number(h.count), 0);
  const ci = metrics[0].differenceCi95;
  const decision = !sufficient || failures > 0 ? "INCONCLUSIVE"
    : ci[0] > 0 ? "B improved combined engagement; owner decision required"
      : ci[1] < 0 ? "A improved combined engagement; owner decision required"
        : "INCONCLUSIVE";
  return {
    experiment: EXPERIMENT_ID, generatedAt: new Date(now).toISOString(),
    plan: { assumedBaseline: 0.20, meaningfulRelativeUplift: 0.25, meaningfulAbsoluteUplift: 0.05,
      alpha: 0.05, power: 0.80, targetPerVariant: 1100, enrollmentDays: 28,
      minimumEnrollmentDays: 14, conversionWindowDays: 7, earliestDecisionDay: 35,
      baselineIsAssumptionNotObserved: true, start: Number.isFinite(launch) ? new Date(launch).toISOString() : null },
    exposures: variants.map(v => ({ variant: v.variant, unique: v.exposed, mature: v.mature,
      pending: v.exposed - v.mature, observedShare: n ? v.exposed / n : null,
      firstExposure: v.first_exposure ?? null, latestExposure: v.latest_exposure ?? null })),
    allocation: { chiSquare, p: allocationP, warning: allocationP !== null && allocationP < 0.001 },
    metrics, health, decision,
    limitations: [
      "Consenting browsers, not identified people; clearing cookies or switching devices may count again.",
      "Intent clicks, not delivered messages, completed downloads or hiring outcomes.",
      "Mature seven-day cohorts only for rates. Pending visitors remain visible in allocation totals.",
      "No peeking-based early winner. Secondary metrics are descriptive, not independent winner tests.",
      "Blocked clients and network failures are not fully observable. Check server logs and missing telemetry before a decision.",
    ],
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const argument = name => {
    const i = process.argv.indexOf(name);
    return i === -1 ? undefined : process.argv[i + 1];
  };
  if (process.argv.includes("--sql")) {
    process.stdout.write("-- Owner-only aggregate query; choose the correct database in the database pane.\n"
      + reportSql.replaceAll("$1", "'" + EXPERIMENT_ID + "'").replaceAll("$2", "CURRENT_TIMESTAMP") + ";\n"
      + "SELECT metric, sum(count)::int AS count FROM home_experiment_health WHERE experiment='"
      + EXPERIMENT_ID + "' GROUP BY metric ORDER BY metric;\n");
  } else if (argument("--input")) {
    // Aggregate-only import from the production database pane; no credentials.
    const input = JSON.parse(await readFile(argument("--input"), "utf8"));
    if (input.experiment !== EXPERIMENT_ID || !Array.isArray(input.rows) || !Array.isArray(input.health))
      throw Error("Expected {experiment, rows, health} for the production experiment");
    if (input.rows.some(row => "visitor" in row)) throw Error("Import aggregate rows only, not visitor records");
    const result = summarize(input.rows, input.health, { start: argument("--start") ?? input.start });
    process.stdout.write(JSON.stringify({ source: "Owner-supplied aggregates; verify export environment", ...result }, null, 2) + "\n");
  } else {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    try {
      const rows = (await pool.query(reportSql, [EXPERIMENT_ID, new Date()])).rows;
      const health = (await pool.query(`SELECT metric, sum(count)::int AS count FROM home_experiment_health
        WHERE experiment=$1 GROUP BY metric ORDER BY metric`, [EXPERIMENT_ID])).rows;
      const result = JSON.stringify({ database: "Current DATABASE_URL; verify environment before interpreting",
        ...summarize(rows, health) }, null, 2) + "\n";
      const output = argument("--out");
      if (output) {
        const generated = path.resolve(import.meta.dirname, "../../../generated-artifacts");
        const destination = path.resolve(output);
        if (!destination.startsWith(generated + path.sep)) throw Error("Exports must be under generated-artifacts/");
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination, result);
      }
      process.stdout.write(result);
    } finally { await pool.end(); }
  }
}
