import { upcomingMeditationWorkshops, getWorkshopStatus } from "@/data/meditation";

type AnalyticsData = Record<string, string | number | boolean>;
let engagementContext: AnalyticsData = {};

export function setEngagementContext(data: AnalyticsData = {}): void {
  engagementContext = data;
}

declare global {
  interface Window {
    umami?: {
      track(name: string, data?: AnalyticsData): void | Promise<unknown>;
    };
  }
}

export function trackEvent(name: string, data?: AnalyticsData): void {
  if (typeof window === "undefined") return;
  if (typeof navigator !== "undefined" &&
    (navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl)) return;
  if (new URLSearchParams(window.location.search).has("home") || window.location.pathname === "/earlier") return;
  if (typeof document !== "undefined" && /(?:^|;\s*)bg_home_qa=/.test(document.cookie)) return;
  try {
    const result = window.umami?.track(name, { ...engagementContext, ...data });
    if (result) void Promise.resolve(result).catch(() => {});
  } catch {
    // Analytics must never interrupt navigation or other app behavior.
  }
}

// Only public destination paths are included; never queries, email addresses,
// link text, or user-entered content.
export function trackLinkClick(link: HTMLAnchorElement): void {
  const rawHref = link.getAttribute("href");
  if (!rawHref) return;
  const location =
    link.closest("section[id]")?.id ||
    (link.closest("footer") ? "footer" : link.closest("nav, header") ? "navigation" : "hero");

  const resume = link.getAttribute("data-resume");
  if (resume || link.getAttribute("data-experiment-action") === "resume") {
    trackEvent("resume_download_clicked", { location: resume || location });
    return;
  }
  const meditationAction = link.getAttribute("data-meditation-action");
  if (meditationAction === "registration") {
    const workshop = upcomingMeditationWorkshops.find(
      (item) => item.id === link.getAttribute("data-workshop-id"),
    );
    if (workshop && getWorkshopStatus(workshop) !== "ended") {
      const target = new URL(rawHref, window.location.href);
      const official = new URL(workshop.registrationUrl);
      if (target.origin === official.origin && target.pathname === official.pathname) {
        trackEvent("workshop_registration_clicked", {
          workshop_id: workshop.id,
          location: "meditation-workshops",
          destination: target.hostname + target.pathname,
        });
      }
    }
    return;
  }
  if (meditationAction === "enquiry" && rawHref.startsWith("mailto:")) {
    trackEvent("meditation_enquiry_clicked", {
      method: "email",
      topic: "workshop",
      location: "meditation",
    });
    return;
  }

  if (rawHref.startsWith("mailto:")) {
    trackEvent("contact_clicked", { method: "email", location });
    return;
  }
  if (rawHref.startsWith("#")) {
    trackEvent("section_navigation", { section: rawHref.slice(1), location });
    return;
  }

  const url = new URL(rawHref, window.location.href);
  if (!["http:", "https:"].includes(url.protocol)) return;
  const destination = url.hostname + url.pathname;
  const internal = url.origin === window.location.origin;
  const galleryGroup = link.getAttribute("data-analytics-group") || link.getAttribute("data-group");
  const caseAction = link.getAttribute("data-case-study-action");
  const resource = link.getAttribute("data-meditation-resource");
  if (internal && url.pathname.replace(/\/$/, "") === "/meditation") {
    trackEvent("meditation_page_clicked", { location });
  } else if (caseAction === "read_story" || caseAction === "view_project") {
    trackEvent("case_study_cta_clicked", { action: caseAction, destination, location: "case-study" });
  } else if (resource === "programme" || resource === "research") {
    trackEvent("meditation_resource_clicked", { resource, destination, location });
  } else if (link.hasAttribute("data-article")) {
    trackEvent("writing_article_clicked", { destination, platform: url.hostname });
  } else if (galleryGroup === "education") {
    trackEvent("education_clicked", { destination, location });
  } else if (galleryGroup === "work" || galleryGroup === "project") {
    trackEvent(galleryGroup === "project" ? "project_clicked" : "work_clicked", {
      destination, internal, location,
    });
  } else if ((location === "projects" || location === "work") && !link.closest(".v2-gallery")) {
    trackEvent(location === "projects" ? "project_clicked" : "work_clicked", {
      destination, internal, location,
    });
  } else if (!internal) {
    const platforms: Record<string, string> = {
      "x.com": "x",
      "linkedin.com": "linkedin",
      "bharatgandhi.substack.com": "substack",
      "bg445.medium.com": "medium",
      "www.instagram.com": "instagram",
    };
    const platform = platforms[url.hostname.replace(/^www\./, "")] || platforms[url.hostname];
    trackEvent(platform ? "social_link_clicked" : "external_link_clicked", {
      destination, location, ...(platform ? { platform } : {}),
    });
  }
}
