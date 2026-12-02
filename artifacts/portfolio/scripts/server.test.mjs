import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createPortfolioServer } from "../server/index.mjs";

test("bare-domain redirects preserve meditation paths and Instagram parameters", async () => {
  const server = await createPortfolioServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const instagramAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Instagram 350.0";
  try {
    for (const path of ["/", "/meditation", "/meditation?fbclid=instagram-test&utm_source=instagram"]) {
      for (const header of ["host", "x-forwarded-host"]) {
        // Node fetch can replace a supplied Host header. Use HTTP directly to
        // verify exactly the host that the production ingress forwards.
        const response = await new Promise((resolve, reject) => {
          const request = httpRequest(origin + path, {
            headers: { [header]: "bharatdevgandhi.com", "user-agent": instagramAgent },
          }, (incoming) => {
            incoming.resume();
            incoming.on("end", () => resolve({ status: incoming.statusCode, headers: incoming.headers }));
          });
          request.on("error", reject);
          request.end();
        });
        assert.equal(response.status, 308);
        assert.equal(response.headers.location, "https://www.bharatdevgandhi.com" + path);
      }
    }
    for (const path of ["/meditation", "/meditation?fbclid=instagram-test&utm_source=instagram"]) {
      const response = await fetch(origin + path, {
        headers: { host: "www.bharatdevgandhi.com", "user-agent": instagramAgent },
      });
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.ok(html.includes('id="meditation-page"'));
      assert.ok(html.includes('<link rel="canonical" href="https://www.bharatdevgandhi.com/meditation"'));
      assert.ok(!html.includes("/@fs/"));
    }
    const untrusted = await fetch(origin + "/meditation", {
      headers: { "x-forwarded-host": "attacker.example" }, redirect: "manual",
    });
    assert.equal(untrusted.status, 200);
    assert.equal(untrusted.headers.get("location"), null);
    const alias = await fetch(origin + "/meditation/?fbclid=instagram-test", { redirect: "manual" });
    assert.equal(alias.status, 308);
    assert.equal(alias.headers.get("location"), "/meditation?fbclid=instagram-test");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("both resume links download the real PDF in published snapshots and server HTML", async () => {
  const source = await readFile(new URL(
    "../../../attached_assets/Bharat_Gandhi_Resume_sep26_1792770271972.pdf", import.meta.url,
  ));
  const snapshot = await readFile(new URL("../dist/public/index.html", import.meta.url), "utf8");
  const server = await createPortfolioServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const html = await (await fetch(origin + "/")).text();
    const urls = new Set();
    for (const document of [snapshot, html]) {
      const anchors = document.match(/<a\b[^>]*\bdownload="Bharat_Gandhi_Resume\.pdf"[^>]*>/g) ?? [];
      assert.equal(anchors.length, 2, "Hero and footer must both offer a PDF download");
      for (const anchor of anchors) {
        const href = anchor.match(/\bhref="([^"]+)"/)?.[1];
        assert.match(href ?? "", /^\/assets\/[^/]+\.pdf$/);
        urls.add(href);
        const publishedFile = await readFile(new URL(`../dist/public${href}`, import.meta.url));
        assert.deepEqual(publishedFile, source, "Static downloads must preserve the uploaded PDF");
      }
    }
    assert.equal(urls.size, 1, "Static and server HTML must use the same production asset");
    for (const url of urls) {
      const response = await fetch(origin + url);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/pdf");
      const downloaded = Buffer.from(await response.arrayBuffer());
      assert.equal(downloaded.subarray(0, 5).toString(), "%PDF-");
      assert.deepEqual(downloaded, source, "Downloaded content must be the original PDF, not HTML");
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("production HTTP server removes expired content and schema without a rebuild", async () => {
  let now = Date.parse("2026-11-16T13:14:59Z");
  const server = await createPortfolioServer({ now: () => now });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = async (pathname, init) => {
    const response = await fetch(origin + pathname, init);
    return { response, text: await response.text() };
  };
  const graph = (html) => JSON.parse(html.match(
    /<script id="page-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/,
  )[1])["@graph"];
  try {
    let result = await request("/meditation");
    assert.equal(result.response.status, 200);
    assert.equal(result.response.headers.get("cache-control"), "private, no-store");
    assert.ok(result.text.includes('data-meditation-action="registration"'));
    assert.ok(result.text.includes("Upcoming · online"));
    assert.ok(graph(result.text).some((item) => item["@type"] === "Event"));
    assert.ok(result.text.includes(`data-rendered-at="${now}"`));

    now = Date.parse("2026-11-16T13:15:00Z"); // 18:45 IST, exact start.
    result = await request("/meditation");
    assert.ok(result.text.includes("In progress · check availability"));

    now = Date.parse("2026-11-19T15:15:00Z"); // 20:45 IST, exact end.
    result = await request("/meditation");
    assert.ok(result.text.includes("No upcoming workshops are listed right now."));
    assert.ok(!result.text.includes('data-meditation-action="registration"'));
    assert.ok(!graph(result.text).some((item) => item["@type"] === "Event"));
    const webPage = graph(result.text).find((item) => item["@type"] === "WebPage");
    assert.ok(!webPage.hasPart.some((item) => item["@id"].includes("aol-1067943")));

    const crawler = await request("/meditation", { headers: { "user-agent": "Googlebot" } });
    assert.equal(crawler.text, result.text);
    const head = await request("/meditation", { method: "HEAD" });
    assert.equal(head.response.status, 200);
    assert.equal(head.text, "");
    for (const path of ["/meditation/", "/meditation/index.html"]) {
      const alias = await request(path, { redirect: "manual" });
      assert.equal(alias.response.status, 308);
      assert.equal(alias.response.headers.get("location"), "/meditation");
    }
    for (const route of ["/", "/work/plaza", "/work/audible", "/work/rategain", "/work/fubo"]) {
      const page = await request(route);
      assert.equal(page.response.status, 200);
      assert.ok(page.text.includes('<link rel="canonical"'));
    }
    const sitemap = await request("/sitemap.xml");
    assert.equal(sitemap.response.status, 200);
    assert.ok(sitemap.text.includes("/meditation</loc>"));
    assert.equal((await request("/robots.txt")).response.status, 200);
    const image = await fetch(origin + "/opengraph.jpg");
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/jpeg");
    assert.equal((await request("/healthz")).response.status, 200);
    assert.equal((await request("/not-a-page")).response.status, 404);
    assert.equal((await request("/assets/missing.js")).response.status, 404);
    assert.equal((await request("/%ZZ")).response.status, 400);
    assert.equal((await request("/%2e%2e%2fpackage.json")).response.status, 403);
    assert.equal((await request("/meditation", { method: "POST" })).response.status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
