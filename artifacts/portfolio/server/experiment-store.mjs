import pg from "pg";

const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 90;

export class ExperimentStore {
  constructor({ pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3,
    connectionTimeoutMillis: 3000, statement_timeout: 4000 }) } = {}) {
    this.pool = pool;
  }
  async ready() {
    await this.pool.query("SELECT experiment FROM home_experiment_visitors LIMIT 0");
    await this.pool.query("SELECT metric FROM home_experiment_health LIMIT 0");
  }
  async health(experiment, metric, now) {
    await this.pool.query(`INSERT INTO home_experiment_health (experiment, day, metric, count)
      VALUES ($1, $2, $3, 1) ON CONFLICT (experiment, day, metric)
      DO UPDATE SET count = home_experiment_health.count + 1`,
    [experiment, new Date(now).toISOString().slice(0, 10), metric]);
  }
  async record(claims, kind, now) {
    const { experiment, visitor, variant } = claims;
    if (kind === "withdraw") {
      await this.pool.query("DELETE FROM home_experiment_visitors WHERE experiment=$1 AND visitor=$2",
        [experiment, visitor]);
      await this.health(experiment, "withdrawals", now);
      return true;
    }
    let result;
    if (kind === "expose") {
      result = await this.pool.query(`INSERT INTO home_experiment_visitors
        (experiment, visitor, variant, exposed_at) VALUES ($1, $2, $3, $4)
        ON CONFLICT (experiment, visitor) DO NOTHING RETURNING visitor`,
      [experiment, visitor, variant, new Date(now)]);
    } else {
      // Column comes only from this closed allowlist, never from request text.
      const column = { contact: "contact_at", resume: "resume_at", explore: "explore_at" }[kind];
      if (!column) throw new Error("Unknown outcome");
      result = await this.pool.query(`UPDATE home_experiment_visitors SET ${column}=$4
        WHERE experiment=$1 AND visitor=$2 AND variant=$3 AND ${column} IS NULL
        AND exposed_at <= $4 AND exposed_at > $5 RETURNING visitor`,
      [experiment, visitor, variant, new Date(now), new Date(now - WINDOW_MS)]);
    }
    await this.health(experiment, result.rowCount ? kind : "duplicate_or_ineligible", now);
    return result.rowCount > 0;
  }
  async prune(now) {
    // Bounded retention, both at startup and periodically. No schema mutation.
    const cutoff = new Date(now - RETENTION_DAYS * 86400000);
    await this.pool.query("DELETE FROM home_experiment_visitors WHERE exposed_at < $1", [cutoff]);
    await this.pool.query("DELETE FROM home_experiment_health WHERE day < $1",
      [cutoff.toISOString().slice(0, 10)]);
  }
  async close() { await this.pool.end(); }
}
