import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../server/experiment-client.js", import.meta.url), "utf8");
const settle = () => new Promise(resolve => setImmediate(resolve));

async function browser({ failures = 0, preference = null, optedOut = false } = {}) {
  const listeners = new Map(), calls = [];
  const appended = [];
  let reloads = 0;
  class Element {
    dataset = {};
    style = {};
    children = [];
    append(node) { this.children.push(node); }
    setAttribute() {}
    addEventListener() {}
    remove() {}
    closest() { return null; }
  }
  const document = {
    body: Object.assign(new Element(), { append(node) { appended.push(node); } }), visibilityState: "visible",
    getElementById: () => ({ textContent: JSON.stringify({
      eligible: !optedOut, privacyEligible: true, optedOut, home: true, ticket: optedOut ? null : "unit-test-ticket",
      visual: "v2", assignment: "v2",
    }) }),
    querySelector: () => null, createElement: () => new Element(),
    addEventListener: (name, callback) => listeners.set(name, callback),
  };
  vm.runInNewContext(source, {
    document, Element, URL, navigator: {}, location: { href: "https://example.test/", pathname: "/", reload() { reloads++; } },
    localStorage: { getItem: () => preference, setItem() {} }, window: {},
    setInterval: () => 1, clearInterval() {},
    addEventListener: (name, callback) => listeners.set(name, callback),
    fetch: async (_, options) => {
      calls.push(JSON.parse(options.body));
      if (failures-- > 0) throw Error("Offline");
      return { ok: true, json: async () => ({ accepted: true }) };
    },
  });
  await settle();
  const click = async (kind, href = "/work/fubo") => {
    const link = new Element();
    link.dataset.experimentAction = kind;
    link.getAttribute = name => name === "href" ? href : null;
    link.closest = () => null;
    link.hasAttribute = () => false;
    const target = new Element();
    target.closest = () => link;
    listeners.get("click")({ isTrusted: true, button: 0, target });
    await settle();
  };
  return { calls, listeners, Element, click, appended, get reloads() { return reloads; },
    settings: appended[0], button: appended[0]?.children[3], status: appended[0]?.children[2] };
}

test("automatic exposure has no entry popup; filters and education do not qualify; outcomes deduplicate", async () => {
  const b = await browser();
  assert.equal(b.appended.length, 1, "Only collapsed footer settings are inserted");
  assert.equal(b.settings.children[0].textContent, "Privacy settings");
  assert.ok(!b.settings.open, "Measurement status is not visible until settings are expanded");
  assert.equal(b.button.textContent, "Opt out of homepage measurement");
  assert.deepEqual(b.calls.map(c => c.kind), ["expose"]);
  b.listeners.get("click")({ isTrusted: true, button: 0, target: new b.Element() }); // Radio filter.
  await b.click("none", "/work/cornell-tech");
  assert.equal(b.calls.length, 1);
  await b.click("explore");
  await b.click("resume", "/assets/resume.pdf");
  await b.click("contact", "mailto:owner@example.test");
  await b.click("explore"); await b.click("contact", "mailto:owner@example.test");
  assert.deepEqual(b.calls.map(c => c.kind), ["expose", "explore", "resume", "contact"]);
  assert.ok(b.calls.every(c => Object.keys(c).sort().join(",") === "kind,ticket"));
});

test("previous opt-out is honoured without an exposure or a prompt", async () => {
  const b = await browser({ preference: "no" });
  assert.deepEqual(b.calls.map(c => c.kind), ["withdraw"]);
  await b.click("resume", "/assets/resume.pdf");
  assert.deepEqual(b.calls.map(c => c.kind), ["withdraw"]);
  assert.equal(b.button.textContent, "Enable homepage measurement");
  assert.equal(b.status.textContent, "Homepage comparison: off for this browser.");
});

test("footer opt-out erases the record and stops future outcomes", async () => {
  const b = await browser();
  await b.button.onclick(); await settle();
  await b.click("explore");
  assert.deepEqual(b.calls.map(c => c.kind), ["expose", "withdraw"]);
  assert.equal(b.button.textContent, "Enable homepage measurement");
  assert.notEqual(b.button.disabled, true, "The preference is reversible");
});

test("a previously opted-out browser can explicitly re-enable without being tracked beforehand", async () => {
  const b = await browser({ optedOut: true, preference: "no" });
  assert.deepEqual(b.calls, []);
  assert.equal(b.button.textContent, "Enable homepage measurement");
  assert.ok(!b.settings.open);
  await b.button.onclick();
  assert.deepEqual(b.calls.map(c => c.kind), ["enable"]);
  assert.equal(b.reloads, 1, "Reload obtains a new server assignment after clearing opt-out");
});

test("offline exposure/outcome retries in order without Umami", async () => {
  const b = await browser({ failures: 2 });
  await b.click("explore");
  assert.ok(!b.calls.some(c => c.kind === "explore"), "Outcome waits for exposure delivery");
  b.listeners.get("online")(); await settle();
  assert.deepEqual(b.calls.map(c => c.kind), ["expose", "expose", "expose", "explore"]);
  b.listeners.get("online")(); await settle();
  assert.equal(b.calls.length, 4, "Acknowledged outcome is not sent again");
});
