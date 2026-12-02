// The only script the gallery pages load. They are complete without it: the
// filters are radio buttons styled with :has(), and every card is a link.
// This adds the existing (umami) analytics, a screen-reader status for the
// filters, a fallback for browsers without :has(), and the "Recruiters" jump.
//
// It does NOT record the first-party home comparison. The server injects its
// own collector before </body>, which observes every anchor itself and reads
// the data-experiment-* attributes. Filters are form inputs, not anchors, so
// they never count as an explore action.
import "./v2.css";
import { trackEvent, trackLinkClick } from "@/lib/analytics";
import { startEngagement } from "@/lib/engagement";

startEngagement(window.location.pathname);

const labels: Record<string, string> = {};
const supportsHas = typeof CSS !== "undefined" && CSS.supports?.("selector(:has(*))");

function gallery() {
  return document.querySelector<HTMLElement>(".v2-gallery");
}

function applyFilter(group: string, announce: boolean) {
  const root = gallery();
  if (!root) return;
  const tiles = Array.from(root.querySelectorAll<HTMLElement>(".v2-tile"));
  const lead = root.querySelector<HTMLElement>(".v2-lead");
  const visible = (tile: HTMLElement) => {
    const kind = tile.dataset.group;
    if (kind === "recruiters") return group === "recruiters";
    if (group === "all") return true;
    if (group === "teaching") return kind === "teaching" || kind === "me";
    return kind === group;
  };
  if (!supportsHas) {
    tiles.forEach((tile) => {
      tile.hidden = !visible(tile);
    });
    if (lead) lead.hidden = !["all", "work"].includes(group);
  }
  if (announce) {
    const count = tiles.filter((tile) => visible(tile)).length;
    const status = document.getElementById("gallery-status");
    if (status) status.textContent = `${labels[group] ?? "Everything"}: ${count} ${count === 1 ? "item" : "items"}`;
    try {
      trackEvent("gallery_filtered", { group });
    } catch {
      // Analytics must never get in the way.
    }
  }
}

function selected() {
  return document.querySelector<HTMLInputElement>('.v2-filter input[name="group"]:checked')?.value ?? "all";
}

function showRecruiters() {
  const option = document.getElementById("group-recruiters") as HTMLInputElement | null;
  if (!option) return;
  option.checked = true;
  applyFilter("recruiters", true);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("work")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

function onClick(event: MouseEvent) {
  if (event.type === "auxclick" && event.button !== 1) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest<HTMLAnchorElement>("a[href]");
  if (!link) return;
  if (link.hasAttribute("data-show-recruiters") && document.getElementById("group-recruiters")) {
    event.preventDefault();
    showRecruiters();
    return;
  }
  try {
    trackLinkClick(link);
  } catch {
    // Analytics must never get in the way of a click.
  }
}

document.querySelectorAll<HTMLInputElement>('.v2-filter input[name="group"]').forEach((input) => {
  labels[input.value] = input.nextElementSibling?.textContent ?? input.value;
  input.addEventListener("change", () => applyFilter(input.value, true));
});
// The filters are a radio group, not a form to submit.
document.querySelector(".v2-filter")?.addEventListener("submit", (event) => event.preventDefault());
applyFilter(selected(), false);

document.addEventListener("click", onClick, true);
document.addEventListener("auxclick", onClick, true);
if (window.location.hash === "#recruiters") showRecruiters();
window.addEventListener("hashchange", () => {
  if (window.location.hash === "#recruiters") showRecruiters();
});
