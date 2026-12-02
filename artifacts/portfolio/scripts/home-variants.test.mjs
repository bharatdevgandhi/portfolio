// Renderer contract for the home comparison, against the compiled build.
// Run after `vite build` + `vite build --ssr` + `node scripts/prerender.mjs`.
//
//   node --test scripts/home-variants.test.mjs
//
// The server (server/index.mjs) owns assignment, cookies, ?home= and the
// collector script. This file only checks what renderPage(template, route,
// now, variant) returns for each variant.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const template = await readFile(path.join(dist, "client-template.html"), "utf8");
const { renderPage, getSeoPages, shellFor } = await import(pathToFileURL(path.join(dist, "server", "entry-server.js")).href);
const now = Date.parse("2026-10-01T00:00:00Z");
const appScript = /<script type="module"[^>]*src="[^"]*\/assets\/main-/;

test("v1 renders the editorial home as the hydrated app", () => {
  const html = renderPage(template, "/", now, "v1");
  assert.ok(html.includes('data-home-variant="v1"'));
  assert.ok(html.includes('data-shell="app"'));
  assert.match(html, appScript, "the control loads the app bundle");
  assert.ok(html.includes("Selected Work"));
  assert.ok(!html.includes("v2-gallery"));
  // Fubo is a project on the control, never Selected Work.
  const selected = html.slice(html.indexOf('id="work"'), html.indexOf('id="writing"'));
  assert.ok(!/Fubo/i.test(selected));
});

test("v2 renders the gallery as static HTML with its own small entry", () => {
  const html = renderPage(template, "/", now, "v2");
  assert.ok(html.includes('data-home-variant="v2"'));
  assert.ok(html.includes('data-shell="gallery"'));
  assert.ok(html.includes("v2-gallery"));
  assert.doesNotMatch(html, appScript, "the gallery does not load the app bundle");
  assert.match(html, /<script type="module"[^>]*\/assets\/v2-/);
  assert.ok(!html.includes("<!--V2_ASSETS"));
  // Filters work without script: radio inputs styled with :has().
  assert.ok(html.includes('id="group-writing"'));
  assert.ok(html.includes('id="group-project"'));
});

test("both homes share SEO, so crawlers see one page", () => {
  const head = (html) => html.slice(html.indexOf("<!-- ROUTE_SEO_START -->"), html.indexOf("<!-- ROUTE_SEO_END -->"));
  assert.equal(head(renderPage(template, "/", now, "v1")), head(renderPage(template, "/", now, "v2")));
});

test("first-party actions are marked on both homes", () => {
  for (const variant of ["v1", "v2"]) {
    const html = renderPage(template, "/", now, variant);
    assert.match(html, /data-experiment-action="explore"/, variant);
    assert.match(html, /data-experiment-action="resume"/, variant);
  }
  const v1 = renderPage(template, "/", now, "v1");
  assert.match(v1, /href="mailto:[^"]+"[^>]*data-experiment-action="contact"/);
  for (const destination of ["work/audible", "work/rategain", "work/plaza", "work/fubo"]) {
    assert.ok(v1.includes(`data-experiment-destination="${destination}"`), destination);
  }
  const v2 = renderPage(template, "/", now, "v2");
  assert.ok(v2.includes('data-experiment-destination="work/district"'));
  assert.match(v2, /class="v2-tile v2-essay"[^>]*data-experiment-action="none"/, "essays are not explore actions");
});

test("shared pages do not depend on the variant", () => {
  for (const page of getSeoPages(now).filter((item) => item.path !== "/")) {
    const strip = (html) => html.replace(/data-home-variant="v[12]"/, "");
    assert.equal(strip(renderPage(template, page.path, now, "v1")), strip(renderPage(template, page.path, now, "v2")), page.path);
  }
  assert.equal(shellFor("/meditation", "v2"), "app");
  assert.equal(shellFor("/work/audible", "v1"), "gallery");
});

test("detail pages replace the retired addresses", () => {
  const paths = getSeoPages(now).map((page) => page.path);
  for (const path of ["/work/audible", "/work/rategain", "/work/plaza", "/work/fubo", "/work/district"]) {
    assert.ok(paths.includes(path), path);
  }
  for (const retired of ["/audible", "/rategain", "/cornell", "/fubo", "/v1", "/agents"]) {
    assert.ok(!paths.includes(retired), retired);
    assert.equal(renderPage(template, retired, now, "v2"), null);
  }
});

test("meditation keeps the confirmed November 2026 workshop", () => {
  const html = renderPage(template, "/meditation", now, "v2");
  assert.ok(html.includes("16–19 November 2026"));
  assert.ok(html.includes("6:45–8:45 PM"));
});

test("unverified claims are not published", () => {
  const all = getSeoPages(now).map((page) => renderPage(template, page.path, now, "v2")).join("\n")
    + renderPage(template, "/", now, "v1");
  for (const banned of [/H-1B/i, /work visa/i, /work authori[sz]ation/i, /open to relocation/i,
    /open to product roles/i, /chrome\.google\.com\/webstore/i, /plaza\.app/i, /Chrome extension/i]) {
    assert.doesNotMatch(all, banned);
  }
});
