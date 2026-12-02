import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createExperiment } from "./experiment.mjs";
export { chooseHome } from "./experiment.mjs";

const defaultDist = fileURLToPath(new URL("../dist/", import.meta.url));
const mimeTypes = {
  ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8", ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".gif": "image/gif",
  ".ico": "image/x-icon", ".pdf": "application/pdf", ".woff2": "font/woff2",
};

const moved = new Map([
  ["/audible", "/work/audible"], ["/rategain", "/work/rategain"],
  ["/cornell", "/work/plaza"], ["/fubo", "/work/fubo"], ["/v2", "/"],
  ["/v2/meditation", "/meditation"],
]);

export async function createPortfolioServer({ distDir = defaultDist, now = () => Date.now(),
  experimentOptions = {}, v1Share } = {}) {
  const publicDir = path.resolve(distDir, "public");
  const template = await readFile(path.join(distDir, "client-template.html"), "utf8");
  const { renderPage, getSeoPages, siteOrigin } = await import(pathToFileURL(path.join(distDir, "server", "entry-server.js")).href);
  const routes = new Set(getSeoPages().map((page) => page.path));
  const experiment = await createExperiment({ now, ...experimentOptions,
    ...(v1Share === undefined ? {} : { share: v1Share }) });

  const server = createServer(async (request, response) => {
    const send = (status, content, type = "text/plain; charset=utf-8", cache = "no-store") => {
      response.writeHead(status, {
        "content-type": type,
        "cache-control": cache,
        "x-content-type-options": "nosniff",
        "content-length": Buffer.byteLength(content),
      });
      response.end(request.method === "HEAD" ? undefined : content);
    };
    try {
      const url = new URL(request.url ?? "/", "http://portfolio.internal");
      let pathname;
      try { pathname = decodeURIComponent(url.pathname); }
      catch { send(400, "Invalid request path"); return; }
      if (pathname.includes("\0")) { send(400, "Invalid request path"); return; }
      if (pathname === "/healthz") { send(200, "ok"); return; }
      const forwardedHost = request.headers["x-forwarded-host"];
      const host = (typeof forwardedHost === "string" ? forwardedHost : request.headers.host ?? "")
        .toLowerCase().replace(/:\d+$/, "");
      if (host === "bharatdevgandhi.com") {
        // DNS and TLS must reach this server first; preserve Instagram query data.
        // A fixed origin prevents untrusted Host or request paths becoming open redirects.
        response.writeHead(308, {
          location: `${siteOrigin}${url.pathname}${url.search}`,
          "cache-control": "no-store",
        });
        response.end();
        return;
      }
      if (pathname === "/__experiment/events" && request.method === "POST") {
        await experiment.collect(request, response, host); return;
      }
      if (!["GET", "HEAD"].includes(request.method ?? "")) {
        response.setHeader("allow", "GET, HEAD");
        send(405, "Method not allowed"); return;
      }
      if (pathname === "/__experiment/client.js") {
        send(200, experiment.script, "text/javascript; charset=utf-8"); return;
      }
      const route = pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "") || "/";
      const target = moved.get(route) ?? (route.startsWith("/v2/work/") ? route.slice(3) : null);
      if (target) {
        response.writeHead(308, { location: target + url.search, "cache-control": "no-store" });
        response.end(); return;
      }
      if (routes.has(route) || route === "/earlier") {
        if (pathname !== route) {
          response.writeHead(308, { location: route + url.search, "cache-control": "no-store" });
          response.end();
          return;
        }
        const choice = experiment.page(request, response, url, route, host);
        const html = renderPage(template, route === "/earlier" ? "/" : route, now(), choice.variant);
        if (!html) throw new Error(`Missing page renderer for ${route}`);
        const bootstrap = JSON.stringify(choice.context).replaceAll("<", "\\u003c");
        const document = html.replace("</body>", `<script type="application/json" id="homepage-experiment">${bootstrap}</script><script defer src="/__experiment/client.js"></script></body>`);
        response.setHeader("x-robots-tag", route === "/earlier" || url.searchParams.has("home") ? "noindex, follow" : "all");
        send(200, document, "text/html; charset=utf-8", "private, no-store");
        return;
      }
      const filePath = path.resolve(publicDir, `.${pathname}`);
      if (!filePath.startsWith(`${publicDir}${path.sep}`)) {
        send(403, "Forbidden"); return;
      }
      let file;
      try {
        if (!(await stat(filePath)).isFile()) { send(404, "Not found"); return; }
        file = await readFile(filePath);
      } catch (error) {
        if (error.code === "ENOENT" || error.code === "ENOTDIR") {
          send(404, "Not found"); return;
        }
        throw error;
      }
      send(200, file, mimeTypes[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
        pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
    } catch (error) {
      console.error("Portfolio request failed:", error);
      if (!response.headersSent) send(500, "Unable to load this page.");
      else response.end();
    }
  });
  server.once("close", () => { void experiment.close(); });
  return server;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("A valid PORT is required.");
  }
  const server = await createPortfolioServer();
  server.listen(port, "0.0.0.0", () => console.log(`Portfolio production server listening on ${port}`));
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
