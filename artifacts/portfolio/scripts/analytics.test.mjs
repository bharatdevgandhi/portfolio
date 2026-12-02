import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const vite = await createServer({
  configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  logLevel: "error", server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, entries: [] },
});
after(() => vite.close());
const { trackLinkClick, trackEvent } = await vite.ssrLoadModule("/src/lib/analytics.ts");
const { EngagementSession, startEngagement } = await vite.ssrLoadModule("/src/lib/engagement.ts");

function anchor(href, attrs = {}, section = "work", gallery = true) {
  return {
    getAttribute: name => name === "href" ? href : attrs[name] ?? null,
    hasAttribute: name => name in attrs,
    closest: selector => selector === "section[id]" ? { id: section }
      : selector === ".v2-gallery" && gallery ? {} : null,
  };
}

test("gallery links emit exactly one correctly classified event without private query data", () => {
  const events = [];
  globalThis.window = {
    location: new URL("https://example.com/"),
    umami: { track: (name, data) => events.push({ name, data }) },
  };
  try {
    trackLinkClick(anchor("/work/fubo?email=private", { "data-analytics-group": "project" }));
    trackLinkClick(anchor("/work/audible", { "data-analytics-group": "work" }));
    trackLinkClick(anchor("/work/manipal", { "data-analytics-group": "education" }));
    trackLinkClick(anchor("https://bg445.medium.com/article?token=private", { "data-article": "" }));
    trackLinkClick(anchor("/meditation?utm_source=private", { "data-analytics-group": "teaching" }));
    trackLinkClick(anchor("https://example.org/story?secret=private", { "data-case-study-action": "read_story" }));
    trackLinkClick(anchor("https://example.org/programme", { "data-meditation-resource": "programme" }, "teacher"));
    trackLinkClick(anchor("https://jamanetwork.com/study", { "data-meditation-resource": "research" }, "evidence"));
    assert.deepEqual(events.map(e => e.name), [
      "project_clicked", "work_clicked", "education_clicked", "writing_article_clicked",
      "meditation_page_clicked", "case_study_cta_clicked",
      "meditation_resource_clicked", "meditation_resource_clicked",
    ]);
    assert.ok(!JSON.stringify(events).includes("private"));
    assert.ok(events.every(e => e.name.length < 50 && /^[a-z_]+$/.test(e.name)));
    assert.ok(events.every(e => Object.values(e.data).every(v => ["string", "boolean", "number"].includes(typeof v))));
    const count = events.length;
    trackLinkClick(anchor("/credits.txt"));
    assert.equal(events.length, count, "Unclassified gallery links are not work conversions");
  } finally { delete globalThis.window; }
});

test("tracking tolerates SSR, missing tracker, thrown errors and rejected promises", async () => {
  assert.doesNotThrow(() => trackEvent("test_event"));
  globalThis.window = { location: new URL("https://example.com/") };
  try {
    assert.doesNotThrow(() => trackLinkClick(anchor("/meditation")));
    window.umami = { track: () => { throw Error("Blocked"); } };
    assert.doesNotThrow(() => trackLinkClick(anchor("/meditation")));
    window.umami = { track: () => Promise.reject(Error("Offline")) };
    trackLinkClick(anchor("/meditation"));
    await new Promise(resolve => setImmediate(resolve));
  } finally { delete globalThis.window; }
});

test("resume, contact and www LinkedIn are classified once, including delegated resume clicks", () => {
  const events = [];
  globalThis.window = { location: new URL("https://example.com/"), umami: { track: (name, data) => events.push({ name, data }) } };
  try {
    trackLinkClick(anchor("/assets/resume.pdf?private=value", { "data-resume": "footer" }));
    trackLinkClick(anchor("mailto:private@example.com?subject=private"));
    trackLinkClick(anchor("https://www.linkedin.com/in/public-profile/?token=private", {}, "footer"));
    assert.deepEqual(events.map(e => e.name), ["resume_download_clicked", "contact_clicked", "social_link_clicked"]);
    assert.equal(events[0].data.location, "footer");
    assert.equal(events[2].data.platform, "linkedin");
    assert.ok(!JSON.stringify(events).includes("private"));
  } finally { delete globalThis.window; }
});

test("active time excludes idle and hidden time; time/section milestones occur once", () => {
  const events = [];
  const s = new EngagementSession({ page: "/" }, 0, (name, data) => events.push({ name, data }));
  s.section("work", true);
  for (let t = 1000; t <= 120_000; t += 1000) s.sample(t, true);
  assert.equal(s.context().active_seconds, 30, "Only the first thirty seconds count without interaction");
  assert.equal(events.filter(e => e.name === "section_engaged").length, 1);
  assert.deepEqual(events.filter(e => e.name === "active_time_milestone").map(e => e.data.threshold_seconds), [15, 30]);
  s.interact(120_000);
  for (let t = 121_000; t <= 140_000; t += 1000) s.sample(t, false);
  assert.equal(s.context().active_seconds, 30, "Hidden/unfocused time does not count");
  s.interact(140_000);
  for (let t = 141_000; t <= 410_000; t += 1000) {
    if (t % 20_000 === 0) s.interact(t);
    s.sample(t, true);
  }
  assert.equal(s.context().active_seconds, 300);
  assert.deepEqual(events.filter(e => e.name === "active_time_milestone").map(e => e.data.threshold_seconds), [15, 30, 60, 120, 300]);
  s.finish(); s.finish();
  assert.equal(events.filter(e => e.name === "engagement_summary").length, 1);
});

test("scroll milestones are bounded and deduplicated; suspended clocks cannot inflate time", () => {
  const events = [];
  const s = new EngagementSession({ page: "/meditation" }, 0, (name, data) => events.push({ name, data }));
  s.scroll(40, false);
  assert.equal(events.length, 0, "Initial viewport is not a scroll action");
  s.scroll(91); s.scroll(20); s.scroll(91); s.scroll(999); s.scroll(NaN);
  assert.deepEqual(events.map(e => e.data.depth_percent), [25, 50, 75, 90, 100]);
  s.sample(20_000, true);
  assert.equal(s.context().active_seconds, 1, "A delayed tick adds at most one second");
  const empty = new EngagementSession({}, 0, (name, data) => events.push({ name, data }));
  empty.finish();
  assert.equal(events.filter(e => e.name === "engagement_summary").length, 0);
});

test("browser wiring enriches clicks, cleans up, and resets per SPA route and back/forward restore", () => {
  const oldPerformance = Object.getOwnPropertyDescriptor(globalThis, "performance");
  let time = 0, id = 0;
  const intervals = new Map(), frames = new Map(), events = [];
  const w = new EventTarget(), d = new EventTarget();
  Object.assign(w, {
    location: new URL("https://example.com/"), scrollY: 0, innerHeight: 800,
    umami: { track: (name, data) => events.push({ name, data }) },
    setInterval: callback => { intervals.set(++id, callback); return id; },
    clearInterval: key => intervals.delete(key),
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: key => frames.delete(key),
  });
  Object.assign(d, {
    cookie: "", visibilityState: "visible", hasFocus: () => true,
    documentElement: { scrollHeight: 4000 }, querySelector: () => null, querySelectorAll: () => [],
  });
  globalThis.window = w; globalThis.document = d;
  Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => time } });
  const advance = seconds => { for (let i = 0; i < seconds; i++) { time += 1000; intervals.forEach(fn => fn()); } };
  let stop;
  try {
    stop = startEngagement("/");
    advance(20);
    trackLinkClick(anchor("mailto:private@example.com"));
    const click = events.find(e => e.name === "contact_clicked");
    assert.equal(click.data.page, "/");
    assert.equal(click.data.active_seconds, 20);
    d.visibilityState = "hidden"; d.dispatchEvent(new Event("visibilitychange"));
    advance(50);
    d.visibilityState = "visible"; d.dispatchEvent(new Event("visibilitychange")); w.dispatchEvent(new Event("focus"));
    w.scrollY = 3200; w.dispatchEvent(new Event("scroll"));
    [...frames.values()].forEach(fn => fn()); frames.clear();
    assert.equal(events.filter(e => e.name === "scroll_depth").length, 5);
    w.dispatchEvent(new Event("pagehide"));
    stop();
    assert.equal(events.filter(e => e.name === "engagement_summary").length, 1);
    assert.equal(events.find(e => e.name === "engagement_summary").data.active_seconds, 20);
    assert.equal(intervals.size, 0);

    w.location = new URL("https://example.com/meditation?private=value");
    stop = startEngagement("/meditation");
    advance(5); w.dispatchEvent(new Event("pagehide"));
    const restore = new Event("pageshow");
    Object.defineProperty(restore, "persisted", { value: true });
    w.dispatchEvent(restore);
    advance(2);
    stop();
    const summaries = events.filter(e => e.name === "engagement_summary");
    assert.deepEqual(summaries.map(e => [e.data.page, e.data.active_seconds]), [["/", 20], ["/meditation", 5], ["/meditation", 2]]);
    assert.ok(!JSON.stringify(events).includes("private"));

    w.location = new URL("https://example.com/?home=v2");
    startEngagement("/")();
    trackEvent("contact_clicked");
    assert.equal(events.filter(e => e.name === "contact_clicked").length, 1, "QA generates no custom analytics");
    assert.equal(intervals.size, 0);
  } finally {
    stop?.();
    delete globalThis.window; delete globalThis.document;
    Object.defineProperty(globalThis, "performance", oldPerformance);
  }
});

test("DNT, GPC and preview exclusion prevent custom events and engagement timers", () => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const events = [];
  globalThis.window = { location: new URL("https://example.com/"), umami: { track: name => events.push(name) } };
  globalThis.document = { cookie: "" };
  try {
    for (const signals of [{ doNotTrack: "1" }, { globalPrivacyControl: true }]) {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: signals });
      assert.doesNotThrow(() => startEngagement("/")());
      trackEvent("contact_clicked");
    }
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
    document.cookie = "bg_home_qa=1";
    startEngagement("/")();
    trackEvent("resume_download_clicked");
    assert.deepEqual(events, []);
  } finally {
    Object.defineProperty(globalThis, "navigator", nav);
    delete globalThis.window; delete globalThis.document;
  }
});
