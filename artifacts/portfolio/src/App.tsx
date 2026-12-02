import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAnalytics } from "@/hooks/use-analytics";
import { getSeoPages, socialImage } from "./seo";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { homeQuery, type HomeVariant } from "./lib/home-variant";

import Home from "./pages/home";
import Meditation from "./pages/meditation";
import NotFound from "./pages/not-found";
import V2Home from "./v2/V2Home";
import Detail from "./v2/Detail";
import { entryById } from "./v2/content";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
    },
  },
});

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
// The document this app was loaded for. Gallery pages are served by the
// server as static HTML with their own small script; when the app reaches one
// by client navigation, it hands over with a real page load.
const initialPath = typeof window === "undefined" ? null : window.location.pathname;

function GalleryHandoff({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (window.location.pathname === initialPath) return;
    const query = window.location.pathname === `${base}/` || window.location.pathname === base ? homeQuery() : "";
    window.location.replace(window.location.pathname + query + window.location.hash);
  }, []);
  return <>{children}</>;
}

/** Addresses the old detail pages used. The server answers them with 308s; this covers in-app links. */
const legacy: Record<string, string> = {
  "/audible": "/work/audible",
  "/rategain": "/work/rategain",
  "/cornell": "/work/plaza",
  "/fubo": "/work/fubo",
};

function LegacyRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(`${base}${to}`);
  }, [to]);
  return null;
}

function Router({ renderTime, homeVariant }: { renderTime?: number; homeVariant: HomeVariant }) {
  return (
    <Switch>
      <Route path="/">
        {homeVariant === "v1" ? (
          <Home />
        ) : (
          <GalleryHandoff>
            <V2Home />
          </GalleryHandoff>
        )}
      </Route>
      {/* QA address for the editorial home; the server keeps it out of the index. */}
      <Route path="/earlier" component={Home} />
      <Route path="/work/:id">
        {(params) => {
          const entry = entryById(params.id);
          return entry && !entry.page ? (
            <GalleryHandoff>
              <Detail entry={entry} />
            </GalleryHandoff>
          ) : (
            <NotFound />
          );
        }}
      </Route>
      {Object.entries(legacy).map(([from, to]) => (
        <Route key={from} path={from}>
          <LegacyRedirect to={to} />
        </Route>
      ))}
      <Route path="/meditation"><Meditation initialTime={renderTime} /></Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function SeoManager() {
  const [location] = useLocation();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (location.replace(/\/$/, "") !== "/meditation") return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [location]);

  useEffect(() => {
    const seoPages = getSeoPages(now);
    const page =
      seoPages.find((item) => item.path === location.replace(/\/$/, "") || item.path === location) ??
      seoPages[0];
    document.title = page.title;

    const setMeta = (selector: string, attribute: "name" | "property", key: string, content: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.content = content;
    };

    setMeta('meta[name="description"]', "name", "description", page.description);
    setMeta('meta[property="og:title"]', "property", "og:title", page.title);
    setMeta('meta[property="og:description"]', "property", "og:description", page.description);
    setMeta('meta[property="og:type"]', "property", "og:type", page.ogType);
    setMeta('meta[property="og:url"]', "property", "og:url", page.canonical);
    setMeta('meta[property="og:image"]', "property", "og:image", socialImage);
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", page.title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description", page.description);
    setMeta('meta[name="twitter:image"]', "name", "twitter:image", socialImage);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = page.canonical;

    let schema = document.getElementById("page-structured-data") as HTMLScriptElement | null;
    if (!schema) {
      schema = document.createElement("script");
      schema.id = "page-structured-data";
      schema.type = "application/ld+json";
      document.head.appendChild(schema);
    }
    schema.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": page.structuredData,
    });
  }, [location, now]);

  return null;
}

function Analytics() {
  useAnalytics();
  return null;
}

function App({
  ssrPath,
  renderTime,
  homeVariant = "v2",
}: { ssrPath?: string; renderTime?: number; homeVariant?: HomeVariant } = {}) {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={base} ssrPath={ssrPath}>
          <Analytics />
          <Router renderTime={renderTime} homeVariant={homeVariant} />
          <SeoManager />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
