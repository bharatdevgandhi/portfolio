import { createHmac, timingSafeEqual, randomUUID, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ExperimentStore } from "./experiment-store.mjs";

// Automatic enrollment must never be pooled with the earlier opt-in cohort.
export const EXPERIMENT_ID = "portfolio-home-auto-2026-11";
export const COOKIE = "bg_home";
export const DAY = 86400000;
export const crawler = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora|pinterest|vkshare|whatsapp|telegram|gptbot|chatgpt|oai-|claude|anthropic|perplexity|applebot|amazonbot|ccbot|bytespider|meta-external|cohere|duckassist|lighthouse|headless/i;
const cookieValue = (cookie, name) => cookie.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="))?.slice(name.length + 1);

export function signTicket(claims, secret) {
  const encoded = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return encoded + "." + createHmac("sha256", secret).update(encoded).digest("base64url");
}
export function verifyTicket(ticket, secret, experiment, now) {
  try {
    if (typeof ticket !== "string" || ticket.length > 1024 || !secret) return null;
    const [encoded, mac, extra] = ticket.split(".");
    if (extra || !mac) return null;
    const expected = createHmac("sha256", secret).update(encoded).digest();
    const received = Buffer.from(mac, "base64url");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    const c = JSON.parse(Buffer.from(encoded, "base64url").toString());
    if (c.experiment !== experiment || !["v1", "v2"].includes(c.variant)
      || !/^[a-f0-9-]{36}$/.test(c.visitor) || !Number.isSafeInteger(c.issued)
      || c.issued > now || now >= c.issued + 30 * DAY) return null;
    return c;
  } catch { return null; }
}

// Adapted from PR #1's HOME_V1_SHARE switch. Never remembers QA overrides.
export function chooseHome({ share = 50, cookie = "", query = null, userAgent = "",
  random = () => randomInt(0, 2 ** 32) / 2 ** 32, kept = null, enabled = true, force = null } = {}) {
  if (!Number.isFinite(share) || share < 0 || share > 100) throw new Error("HOME_V1_SHARE must be 0–100");
  if (query === "v1" || query === "v2") return { variant: query, qa: true };
  if (force) return { variant: force, qa: true };
  if (crawler.test(userAgent)) return { variant: "v1", qa: true };
  if (!enabled) return { variant: "v1", qa: true };
  if (share === 0 || share === 100) return { variant: share === 100 ? "v1" : "v2", qa: true };
  if (kept) return { variant: kept.variant, qa: false };
  return { variant: random() * 100 < share ? "v1" : "v2", qa: cookie.includes("bg_home_qa=1") };
}

export async function createExperiment({
  enabled = process.env.HOME_EXPERIMENT_ENABLED === "1",
  start = process.env.HOME_EXPERIMENT_START,
  share = Number(process.env.HOME_V1_SHARE ?? 50),
  force = process.env.HOME_FORCE_VARIANT || null,
  secret = process.env.SESSION_SECRET,
  experiment = EXPERIMENT_ID,
  testMode = false,
  store: suppliedStore,
  now = () => Date.now(),
  random,
} = {}) {
  if (!Number.isFinite(share) || share < 0 || share > 100) throw Error("Invalid HOME_V1_SHARE");
  if (force && !["v1", "v2"].includes(force)) throw Error("Invalid HOME_FORCE_VARIANT");
  if (testMode && !experiment.startsWith("test:")) throw Error("Tests require an isolated test: experiment");
  if (enabled && !secret) throw Error("SESSION_SECRET is required for experiment signing");
  const startsAt = Date.parse(start ?? "");
  if (enabled && (!Number.isFinite(startsAt)
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(start))) {
    throw Error("HOME_EXPERIMENT_START must be an ISO UTC launch timestamp");
  }
  const enrolling = () => now() >= startsAt && now() < startsAt + 28 * DAY;
  const store = suppliedStore ?? (enabled ? new ExperimentStore() : null);
  let maintenance;
  if (enabled) {
    await store.ready(); // Fail launch explicitly rather than silently collecting nothing.
    await store.prune(now());
    await store.health(experiment, "collector_started", now());
    maintenance = setInterval(() => store.prune(now()).catch(() => {
      process.stderr.write("Experiment retention maintenance failed\n");
    }), 6 * 3600000);
    maintenance.unref();
  }
  const script = await readFile(new URL("./experiment-client.js", import.meta.url), "utf8");
  // Rate limiting is ephemeral protection only; all measurements are PostgreSQL-backed.
  let globalStart = now(), globalCount = 0;
  const visitors = new Map();
  const limited = (visitor) => {
    const time = now();
    if (time - globalStart >= 60000) { globalStart = time; globalCount = 0; visitors.clear(); }
    const count = (visitors.get(visitor) ?? 0) + 1;
    visitors.set(visitor, count);
    return ++globalCount > 1200 || count > 30;
  };
  const productionHost = host => host === "www.bharatdevgandhi.com";
  const allowed = (request, host) => enabled && (testMode || productionHost(host))
    && !crawler.test(request.headers["user-agent"] ?? "")
    && request.headers.dnt !== "1" && request.headers["sec-gpc"] !== "1";
  const headers = (response) => {
    response.setHeader("cache-control", "private, no-store");
    response.setHeader("vary", "Cookie, User-Agent, DNT, Sec-GPC");
  };
  const setCookie = (response, value, host, clear = false) => {
    const age = clear ? 0 : Math.max(0, Math.floor((verifyTicket(value, secret, experiment, now())?.issued + 30 * DAY - now()) / 1000));
    response.setHeader("set-cookie", `${COOKIE}=${value}; Max-Age=${age || 0}; Path=/; HttpOnly; SameSite=Lax${productionHost(host) ? "; Secure" : ""}`);
  };
  return {
    enabled, script,
    async close() { clearInterval(maintenance); if (!suppliedStore && store) await store.close(); },
    page(request, response, url, route, host) {
      headers(response);
      const cookie = request.headers.cookie ?? "";
      const ticket = cookieValue(cookie, COOKIE);
      const kept = verifyTicket(ticket, secret, experiment, now());
      const qa = url.searchParams.has("home") || route === "/earlier";
      if (qa) response.setHeader("set-cookie", "bg_home_qa=1; Max-Age=1800; Path=/; SameSite=Lax"
        + (productionHost(host) ? "; Secure" : ""));
      const privacyEligible = allowed(request, host) && !qa && !cookie.includes("bg_home_qa=1")
        && !force && share > 0 && share < 100 && !!(kept || enrolling())
        && !!(route === "/" || kept || cookieValue(cookie, "bg_home_optout") === "1");
      const optedOut = cookieValue(cookie, "bg_home_optout") === "1";
      const eligible = privacyEligible && !optedOut;
      const choice = route === "/earlier" ? { variant: "v1", qa: true } : chooseHome({
        share, cookie, query: url.searchParams.get("home"), userAgent: request.headers["user-agent"] ?? "",
        kept, enabled: eligible && (kept || enrolling()), force, random,
      });
      const home = route === "/" || route === "/earlier";
      // Direct detail visitors get no ticket/exposure; existing home assignments survive.
      const measurable = eligible && !force && share > 0 && share < 100 && (kept || home && enrolling());
      const claims = kept ?? (home && measurable ? {
        experiment, visitor: randomUUID(), variant: choice.variant, issued: now(),
      } : null);
      // Assign automatically on the first eligible home response. Measurement still
      // requires the browser to return the cookie, avoiding cookieless denominators.
      if (measurable && claims && !kept) setCookie(response, signTicket(claims, secret), host);
      return {
        variant: home ? choice.variant : "v2",
        context: {
          eligible: !!measurable, home, privacyEligible, optedOut,
          ticket: measurable && claims ? signTicket(claims, secret) : null,
          assignment: measurable && claims ? claims.variant : null,
          visual: home ? choice.variant : "shared",
        },
      };
    },
    async collect(request, response, host) {
      const started = performance.now();
      headers(response);
      const reply = (status, accepted = false) => {
        if (store && performance.now() - started > 1500) {
          void store.health(experiment, "collector_slow", now()).catch(() => {});
        }
        response.writeHead(status, { "content-type": "application/json", "x-content-type-options": "nosniff" });
        response.end(JSON.stringify({ accepted }));
      };
      const origin = request.headers.origin;
      let validOrigin = origin === "https://www.bharatdevgandhi.com";
      if (testMode) {
        try {
          const parsed = new URL(origin);
          const forwarded = request.headers["x-forwarded-host"] ?? request.headers.host;
          validOrigin = ["http:", "https:"].includes(parsed.protocol)
            && (parsed.host === forwarded || parsed.host === request.headers.host);
        } catch { validOrigin = false; }
      }
      if (!allowed(request, host) || typeof origin !== "string" || !validOrigin
        || request.headers["content-type"]?.split(";")[0] !== "application/json"
        || (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")
        || (request.headers.cookie ?? "").includes("bg_home_qa=1")) { reply(403); return; }
      let body = "";
      try {
        for await (const chunk of request) {
          body += chunk.toString();
          if (Buffer.byteLength(body) > 2048) { reply(413); return; }
        }
        const data = JSON.parse(body);
        if (!data || Object.keys(data).some(k => !["kind", "ticket"].includes(k))
          || !["expose", "contact", "resume", "explore", "withdraw", "enable"].includes(data.kind)) { reply(400); return; }
        // Explicit same-origin preference change only: no exposure or visitor
        // record is created here. The next home response assigns normally.
        if (data.kind === "enable") {
          response.setHeader("set-cookie",
            `bg_home_optout=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${productionHost(host) ? "; Secure" : ""}`);
          reply(200, true); return;
        }
        const claims = verifyTicket(data.ticket, secret, experiment, now());
        if (!claims) { reply(403); return; }
        if (limited(claims.visitor)) {
          await store.health(experiment, "rate_limited", now()); reply(429); return;
        }
        const cookie = cookieValue(request.headers.cookie ?? "", COOKIE);
        if (cookie !== data.ticket) { reply(403); return; }
        if (cookieValue(request.headers.cookie ?? "", "bg_home_optout") === "1"
          && data.kind !== "withdraw") { reply(403); return; }
        if (data.kind === "expose" && !enrolling()) { reply(200); return; }
        const accepted = await store.record(claims, data.kind, now());
        if (data.kind === "withdraw") {
          setCookie(response, "", host, true);
          response.setHeader("set-cookie", [response.getHeader("set-cookie"),
            `bg_home_optout=1; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax${productionHost(host) ? "; Secure" : ""}`]);
        }
        reply(200, accepted);
      } catch (error) {
        if (error instanceof SyntaxError) reply(400);
        else {
          // No request body, cookie, query, IP or arbitrary error content in logs.
          process.stderr.write("Experiment collector unavailable\n");
          void store.health(experiment, "collector_errors", now()).catch(() => {});
          reply(503);
        }
      }
    },
  };
}
