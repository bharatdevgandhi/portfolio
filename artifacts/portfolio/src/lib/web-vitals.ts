import { onCLS, onINP, onLCP, onTTFB, type Metric } from "web-vitals";
import { trackEvent } from "./analytics";

let started = false;

/** Document-level field samples; not search rankings or a Lighthouse score. */
export function startWebVitals(context: { page: string; page_design: string }): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const reported = new Set<string>();
  const report = (metric: Metric) => {
    if (reported.has(metric.name) || !Number.isFinite(metric.value)) return;
    reported.add(metric.name);
    trackEvent("web_vital", {
      ...context, metric: metric.name, rating: metric.rating,
      value: metric.name === "CLS" ? Number(metric.value.toFixed(4)) : Math.round(metric.value),
      unit: metric.name === "CLS" ? "score" : "ms",
      scope: "document", active_seconds: 0, scroll_percent: 0,
    });
  };
  // Unsupported APIs simply produce no sample, never a fabricated zero.
  for (const observe of [onCLS, onINP, onLCP, onTTFB]) {
    try { observe(report); } catch { /* Performance collection must not affect the site. */ }
  }
}
