import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createExperiment, chooseHome, signTicket, verifyTicket, DAY } from "../server/experiment.mjs";
import { ExperimentStore } from "../server/experiment-store.mjs";
import { summarize, wilson, reportSql } from "./experiment-report.mjs";

test("50/50 allocation, validated configuration and overrides", () => {
  let seed = 12345, a = 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (let i = 0; i < 10000; i++) a += chooseHome({ share: 50, random }).variant === "v1";
  assert.ok(a > 4800 && a < 5200, `Observed A allocation ${a}`);
  assert.equal(chooseHome({ kept: { variant: "v2" }, random: () => 0 }).variant, "v2");
  assert.deepEqual(chooseHome({ query: "v1" }), { variant: "v1", qa: true });
  assert.equal(chooseHome({ userAgent: "Googlebot" }).qa, true);
  assert.equal(chooseHome({ share: 0 }).variant, "v2");
  assert.equal(chooseHome({ share: 100 }).variant, "v1");
  assert.equal(chooseHome({ enabled: false }).variant, "v1");
  assert.throws(() => chooseHome({ share: NaN }));
});

test("versioned signing rejects forged, future, old and cross-experiment tickets", () => {
  const now = Date.now(), secret = "test-only-key";
  const claims = { experiment: "test:unit", visitor: randomUUID(), variant: "v1", issued: now };
  const ticket = signTicket(claims, secret);
  assert.deepEqual(verifyTicket(ticket, secret, claims.experiment, now), claims);
  assert.equal(verifyTicket(ticket + "x", secret, claims.experiment, now), null);
  assert.equal(verifyTicket(ticket, secret, "new-experiment", now), null);
  assert.equal(verifyTicket(ticket, secret, claims.experiment, now - 1), null);
  assert.equal(verifyTicket(ticket, secret, claims.experiment, now + 30 * DAY), null);
});

test("report uses mature unique combined outcomes, uncertainty and no premature winner", () => {
  const rows = [
    { variant: "v1", exposed: 1250, mature: 1100, combined: 220, contact: 90, resume: 100, explore: 160 },
    { variant: "v2", exposed: 1250, mature: 1100, combined: 275, contact: 100, resume: 180, explore: 160 },
  ];
  const now = Date.now();
  const r = summarize(rows, [], { now, start: new Date(now - 20 * DAY).toISOString() });
  assert.equal(r.metrics[0].a.rate, 0.2);
  assert.equal(r.metrics[0].b.rate, 0.25);
  assert.equal(r.metrics[0].relativeDifference, 0.25);
  assert.equal(r.exposures[0].pending, 150);
  assert.equal(r.decision, "INCONCLUSIVE");
  assert.equal(r.allocation.warning, false);
  assert.equal(summarize([]).metrics[0].differenceCi95, null);
  assert.equal(summarize([]).decision, "INCONCLUSIVE");
  assert.ok(wilson(0, 100)[1] > 0);
  assert.ok(wilson(100, 100)[0] < 1);
  const imbalance = summarize([{ ...rows[0], exposed: 2000 }, { ...rows[1], exposed: 100 }]);
  assert.equal(imbalance.allocation.warning, true);
});

test("real PostgreSQL deduplicates exposures/outcomes and fixes a seven-day conversion window", async () => {
  const store = new ExperimentStore();
  const experiment = "test:postgres:" + randomUUID();
  const claims = { experiment, visitor: randomUUID(), variant: "v1" };
  const time = Date.now();
  try {
    await store.ready();
    assert.equal(await store.record(claims, "contact", time), false, "Direct visits have no exposure");
    assert.equal(await store.record(claims, "expose", time), true);
    assert.equal(await store.record(claims, "expose", time + DAY), false);
    assert.equal(await store.record(claims, "resume", time + 1000), true);
    assert.equal(await store.record(claims, "resume", time + 2000), false);
    assert.equal(await store.record(claims, "contact", time + 3000), true);
    assert.equal(await store.record(claims, "explore", time + 7 * DAY), false);
    const row = (await store.pool.query(reportSql, [experiment, new Date(time + 8 * DAY)])).rows[0];
    assert.equal(row.exposed, 1);
    assert.equal(row.combined, 1, "Combined metric counts once, not the sum of components");
    assert.equal(row.resume, 1); assert.equal(row.contact, 1); assert.equal(row.explore, 0);
    assert.equal(await store.record(claims, "withdraw", time + 1), true);
    assert.equal((await store.pool.query(reportSql, [experiment, new Date(time + 8 * DAY)])).rows.length, 0);
  } finally {
    await store.pool.query("DELETE FROM home_experiment_visitors WHERE experiment=$1", [experiment]);
    await store.pool.query("DELETE FROM home_experiment_health WHERE experiment=$1", [experiment]);
    await store.close();
  }
});

test("HTTP automatically assigns sticky browsers, requires cookies and origin, honours opt-out and privacy signals", async () => {
  let time = Date.now();
  const calls = [];
  const store = {
    ready: async () => {}, prune: async () => {}, health: async () => {},
    record: async (claims, kind) => { calls.push({ claims, kind }); return true; },
  };
  const controller = await createExperiment({ enabled: true, testMode: true,
    experiment: "test:http", start: new Date(time).toISOString(), now: () => time,
    secret: "test-key-only", store, random: () => 0.75 });
  const server = createServer(async (req, res) => {
    if (req.method === "POST") return controller.collect(req, res, req.headers.host);
    const url = new URL(req.url, "http://test");
    const result = controller.page(req, res, url, url.pathname, req.headers.host);
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify(result));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const post = (kind, ticket, cookie = "", originHeader = origin, extra = {}) => fetch(origin + "/__experiment/events",
    { method: "POST", headers: { origin: originHeader, cookie, "content-type": "application/json", ...extra },
      body: JSON.stringify({ kind, ticket }) });
  try {
    const initial = await fetch(origin + "/");
    const page = await initial.json(), ticket = page.context.ticket;
    assert.equal(page.variant, "v2");
    const cookie = initial.headers.get("set-cookie").split(";")[0];
    assert.match(initial.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
    assert.equal(initial.headers.get("cache-control"), "private, no-store");
    assert.equal(calls.length, 0);
    assert.equal((await post("expose", ticket)).status, 403, "Blocked cookies do not produce exposure");
    assert.equal((await post("enroll", ticket, "", "https://attacker.example")).status, 403);
    const returning = await (await fetch(origin + "/", { headers: { cookie } })).json();
    assert.equal(returning.context.ticket, ticket, "Assignment is sticky without asking");
    assert.equal((await post("expose", ticket, cookie, "https://attacker.example")).status, 403);
    assert.equal((await post("expose", ticket, cookie)).status, 200);
    const shared = await (await fetch(origin + "/work/audible", { headers: { cookie } })).json();
    assert.equal(shared.context.assignment, "v2"); assert.equal(shared.context.visual, "shared");
    assert.equal(shared.context.ticket, ticket);
    assert.equal((await post("contact", ticket, cookie)).status, 200);
    assert.equal(calls.at(-1).kind, "contact");
    const direct = await (await fetch(origin + "/work/audible")).json();
    assert.equal(direct.context.eligible, false);
    const qa = await (await fetch(origin + "/?home=v1", { headers: { cookie } })).json();
    assert.equal(qa.variant, "v1"); assert.equal(qa.context.eligible, false);
    assert.equal((await post("resume", ticket, cookie + "; bg_home_qa=1")).status, 403);
    const bot = await (await fetch(origin, { headers: { "user-agent": "Googlebot" } })).json();
    assert.equal(bot.context.eligible, false);
    const privacy = await (await fetch(origin, { headers: { dnt: "1" } })).json();
    assert.equal(privacy.context.eligible, false);
    const gpc = await fetch(origin, { headers: { "sec-gpc": "1" } });
    assert.equal(gpc.headers.get("set-cookie"), null);
    assert.equal((await gpc.json()).context.eligible, false);
    assert.equal((await post("expose", ticket, cookie, origin, { "sec-gpc": "1" })).status, 403);
    let limited;
    for (let i = 0; i < 32; i++) limited = await post("resume", ticket, cookie);
    assert.equal(limited.status, 429);
    time += 60000;
    const withdrawn = await post("withdraw", ticket, cookie);
    assert.equal(withdrawn.status, 200);
    assert.match(withdrawn.headers.get("set-cookie"), /bg_home_optout=1/);
    const optedOut = await fetch(origin, { headers: { cookie: cookie + "; bg_home_optout=1" } });
    const optedContext = (await optedOut.json()).context;
    assert.equal(optedContext.eligible, false);
    assert.equal(optedContext.privacyEligible, true, "An opted-out visitor can still access privacy settings");
    assert.equal(optedContext.optedOut, true);
    assert.equal(optedOut.headers.get("set-cookie"), null);
    assert.equal((await post("contact", ticket, cookie + "; bg_home_optout=1")).status, 403);
    assert.equal((await post("enable", null, "bg_home_optout=1", "https://attacker.example")).status, 403);
    assert.equal((await post("enable", null, "bg_home_optout=1", origin, { "sec-gpc": "1" })).status, 403);
    const recordsBeforeEnable = calls.length;
    const reenabled = await post("enable", null, "bg_home_optout=1");
    assert.equal(reenabled.status, 200);
    assert.match(reenabled.headers.get("set-cookie"), /bg_home_optout=; Max-Age=0/);
    assert.equal(calls.length, recordsBeforeEnable, "Enabling alone does not create an exposure");
    const fresh = await fetch(origin + "/");
    assert.equal((await fresh.json()).context.eligible, true);
    assert.match(fresh.headers.get("set-cookie"), /bg_home=/);
    time += 29 * DAY;
    const ended = await fetch(origin + "/");
    assert.equal((await ended.json()).context.eligible, false, "No new assignments after fixed run period");
    assert.equal(ended.headers.get("set-cookie"), null);
    const preview = await createExperiment({ enabled: true, start: new Date(time).toISOString(),
      secret: "test-key", store });
    const r = preview.page({ headers: { "user-agent": "Browser" } }, { setHeader() {} },
      new URL(origin), "/", "preview.replit.dev");
    assert.equal(r.context.eligible, false); await preview.close();
  } finally { await new Promise(resolve => server.close(resolve)); await controller.close(); }
});
