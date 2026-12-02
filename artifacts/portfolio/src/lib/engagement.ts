import { setEngagementContext, trackEvent } from "./analytics";
import { startWebVitals } from "./web-vitals";

type Data = Record<string, string | number | boolean>;
type Emit = (name: string, data: Data) => void;
const TIME_MARKS = [15, 30, 60, 120, 300];
const SCROLL_MARKS = [25, 50, 75, 90, 100];

/** Aggregate visit state only: no identifiers, storage, coordinates or text. */
export class EngagementSession {
  private previous: number;
  private interaction: number;
  private activeMs = 0;
  private maximumScroll = 0;
  private times = new Set<number>();
  private depths = new Set<number>();
  private visible = new Set<string>();
  private dwell = new Map<string, number>();
  private sections = new Set<string>();
  private finished = false;

  constructor(private page: Data, now: number, private emit: Emit) {
    this.previous = this.interaction = now;
  }

  context(): Data {
    return { ...this.page, active_seconds: Math.floor(this.activeMs / 1000), scroll_percent: this.maximumScroll };
  }

  interact(now: number): void { this.interaction = now; }
  section(id: string, visible: boolean): void {
    if (visible) this.visible.add(id);
    else this.visible.delete(id);
  }

  sample(now: number, foreground: boolean): void {
    if (this.finished) return;
    // Cap a tick at one second: suspended/throttled tabs cannot add a large gap.
    const from = Math.max(this.previous, now - 1000);
    const delta = foreground ? Math.max(0, Math.min(now, this.interaction + 30_000) - from) : 0;
    this.previous = now;
    this.activeMs += delta;
    for (const seconds of TIME_MARKS) {
      if (this.activeMs >= seconds * 1000 && !this.times.has(seconds)) {
        this.times.add(seconds);
        this.emit("active_time_milestone", { ...this.context(), threshold_seconds: seconds });
      }
    }
    for (const section of this.visible) {
      const ms = (this.dwell.get(section) ?? 0) + delta;
      this.dwell.set(section, ms);
      if (ms >= 5000 && !this.sections.has(section)) {
        this.sections.add(section);
        this.emit("section_engaged", { ...this.context(), section, threshold_seconds: 5 });
      }
    }
  }

  scroll(percent: number, emit = true): void {
    if (this.finished || !Number.isFinite(percent)) return;
    this.maximumScroll = Math.max(this.maximumScroll, Math.min(100, Math.max(0, Math.floor(percent))));
    if (!emit) return;
    for (const percent of SCROLL_MARKS) {
      if (this.maximumScroll >= percent && !this.depths.has(percent)) {
        this.depths.add(percent);
        this.emit("scroll_depth", { ...this.context(), depth_percent: percent });
      }
    }
  }

  finish(): void {
    if (this.finished) return;
    this.finished = true;
    // Avoid zero-second summaries during route handoffs or React remounts.
    if (this.activeMs < 1000) return;
    this.emit("engagement_summary", { ...this.context(), sections_engaged: this.sections.size });
  }
}

export function startEngagement(path: string): () => void {
  if (typeof window === "undefined") return () => {};
  const page = path.replace(/\/$/, "") || "/";
  if (!/^\/$|^\/meditation$|^\/work\/(?:district|canvasx|audible|rategain|cornell-tech|fubo|plaza|manipal|oneiros)$/.test(page)) return () => {};
  if (navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return () => {};
  if (new URLSearchParams(window.location.search).has("home") ||
    /(?:^|;\s*)bg_home_qa=/.test(document.cookie)) return () => {};

  const context = { page, page_design: document.querySelector(".v2") ? "gallery" : "editorial" };
  const foreground = () => document.visibilityState === "visible" && document.hasFocus();
  const now = () => performance.now();
  let session = new EngagementSession(context, now(), trackEvent);
  let frame = 0;
  let wasForeground = foreground();
  const visibleSections = new Set<string>();
  const refresh = () => setEngagementContext(session.context());
  const sample = () => {
    const currentForeground = foreground();
    session.sample(now(), currentForeground && wasForeground);
    wasForeground = currentForeground;
    refresh();
  };
  const activity = () => {
    sample();
    if (foreground()) session.interact(now());
  };
  const depth = () => {
    const height = document.documentElement.scrollHeight;
    return height ? Math.min(100, Math.floor((window.scrollY + window.innerHeight) / height * 100)) : 0;
  };
  const scroll = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      if (!foreground()) return;
      activity();
      // A non-scrollable page is not evidence of deep scrolling.
      if (document.documentElement.scrollHeight > window.innerHeight + 4) session.scroll(depth());
      refresh();
    });
  };
  const finish = () => { sample(); session.finish(); };
  const restore = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    session = new EngagementSession(context, now(), trackEvent);
    wasForeground = foreground();
    visibleSections.forEach(id => session.section(id, true));
    session.scroll(depth(), false);
    refresh();
  };
  let observer: IntersectionObserver | undefined;
  if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver(entries => {
      sample();
      entries.forEach(entry => {
        const id = entry.target.id || entry.target.getAttribute("aria-labelledby") || "";
        if (!/^[a-z][a-z0-9-]{0,60}$/.test(id)) return;
        if (entry.isIntersecting) visibleSections.add(id);
        else visibleSections.delete(id);
        session.section(id, entry.isIntersecting);
      });
    }, { rootMargin: "-10% 0px -10% 0px", threshold: 0 });
    document.querySelectorAll("section[id], section[aria-labelledby]").forEach(el => observer?.observe(el));
  }
  session.scroll(depth(), false);
  refresh();
  const interval = window.setInterval(sample, 1000);
  const actions = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  actions.forEach(name => window.addEventListener(name, activity, { passive: true }));
  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("focus", activity);
  window.addEventListener("blur", sample);
  document.addEventListener("visibilitychange", sample);
  window.addEventListener("pagehide", finish);
  window.addEventListener("pageshow", restore);
  startWebVitals(context);
  return () => {
    finish();
    window.clearInterval(interval);
    window.cancelAnimationFrame(frame);
    observer?.disconnect();
    actions.forEach(name => window.removeEventListener(name, activity));
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("focus", activity);
    window.removeEventListener("blur", sample);
    document.removeEventListener("visibilitychange", sample);
    window.removeEventListener("pagehide", finish);
    window.removeEventListener("pageshow", restore);
    setEngagementContext();
  };
}
