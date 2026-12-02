import { renderToString } from "react-dom/server";
import App from "./App";
import V2Home from "./v2/V2Home";
import Detail from "./v2/Detail";
import { entryById } from "./v2/content";
import { getSeoPages, socialImage } from "./seo";
import type { HomeVariant } from "./lib/home-variant";

export { getSeoPages, siteOrigin } from "./seo";
export type { HomeVariant } from "./lib/home-variant";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

const V2_ASSETS = /<!--V2_ASSETS (.*?) V2_ASSETS-->\s*/s;

/**
 * Gallery pages are not hydrated. Swap the app's script, stylesheets and web
 * fonts for the small gallery entry that prerender recorded in the template.
 * Without the marker (a template from an older build) the app shell is kept,
 * which still renders the same markup.
 */
function galleryShell(template: string) {
  const assets = template.match(V2_ASSETS)?.[1];
  if (!assets) return template;
  const marker = "<!--gallery-entry-->";
  return template
    .replace(V2_ASSETS, marker)
    .replace(/<script type="module"[^>]*><\/script>\s*/g, "")
    .replace(/<link rel="(?:stylesheet|modulepreload|preconnect)"[^>]*>\s*/g, "")
    .replace(marker, assets);
}

/** Which renderer a path uses. Only "/" depends on the home variant. */
export function shellFor(pathname: string, variant: HomeVariant): "app" | "gallery" {
  if (pathname === "/") return variant === "v1" ? "app" : "gallery";
  if (pathname.startsWith("/work/")) return "gallery";
  return "app";
}

/**
 * Renders one page.
 *
 * `variant` only changes "/": "v1" is the editorial home (the control, the
 * hydrated React app), "v2" the gallery (the candidate, static HTML plus a
 * small script). Every other route renders the same for both groups. The
 * chosen home is written on <html data-home-variant> so the React client can
 * keep it across hydration and client navigation. SEO is identical for both
 * homes: same title, description, canonical and structured data.
 */
export function renderPage(
  template: string,
  pathname: string,
  now = Date.now(),
  variant: HomeVariant = "v2",
): string | null {
  const page = getSeoPages(now).find((item) => item.path === pathname);
  if (!page) return null;
  if (!template.includes("ROUTE_SEO_START") || !template.includes("ROUTE_SEO_END")
    || !template.includes('<div id="root"></div>')) {
    throw new Error("Page template is missing its SEO or rendering placeholders.");
  }
  const homeVariant: HomeVariant = variant === "v1" ? "v1" : "v2";
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const canonical = escapeHtml(page.canonical);
  const image = escapeHtml(socialImage);
  const graph = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": page.structuredData,
  }).replaceAll("<", "\\u003c");
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${canonical}" />`,
    ...(page.noindex ? [`<meta name="robots" content="noindex, follow" />`] : []),
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:type" content="${page.ogType}" />`,
    `<meta property="og:site_name" content="Bharat Gandhi" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:alt" content="Bharat Gandhi — product manager and AI builder" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<script id="page-structured-data" type="application/ld+json">${graph}</script>`,
  ].join("\n    ");

  const shell = shellFor(page.path, homeVariant);
  let markup: string;
  if (shell === "gallery") {
    const entry = page.path.startsWith("/work/") ? entryById(page.path.slice(6)) : undefined;
    markup = renderToString(entry ? <Detail entry={entry} /> : <V2Home />);
  } else {
    markup = renderToString(<App ssrPath={page.path} renderTime={now} homeVariant={homeVariant} />);
  }
  const document = (shell === "gallery" ? galleryShell(template) : template.replace(V2_ASSETS, ""))
    .replace(/<html lang="en"[^>]*>/, `<html lang="en" data-home-variant="${homeVariant}" data-shell="${shell}">`);
  return document.replace(
    /<!-- ROUTE_SEO_START -->[\s\S]*?<!-- ROUTE_SEO_END -->/,
    `<!-- ROUTE_SEO_START -->\n    ${head}\n    <!-- ROUTE_SEO_END -->`,
  ).replace('<div id="root"></div>', `<div id="root">${markup}</div>`);
}
