// Which home a visitor sees at "/". The server decides (cookie, ?home= QA
// override, crawler rules) and writes the answer on <html data-home-variant>.
// The React client reads it once at start-up and keeps it for the whole
// session, so hydration, client navigation and browser back all agree.
// No cookies or experiment state are kept here: the server owns those.

export type HomeVariant = "v1" | "v2";

export const isHomeVariant = (value: unknown): value is HomeVariant => value === "v1" || value === "v2";

let current: HomeVariant | null = null;
let qaOverride: HomeVariant | null = null;

/** Read once in the browser: ?home= first (client preview), then the server's attribute. */
export function initHomeVariant(): HomeVariant {
  if (current) return current;
  if (typeof window === "undefined") return "v2";
  const query = new URLSearchParams(window.location.search).get("home");
  if (isHomeVariant(query)) qaOverride = query;
  const attribute = document.documentElement.dataset.homeVariant;
  current = qaOverride ?? (isHomeVariant(attribute) ? attribute : "v2");
  return current;
}

export function getHomeVariant(): HomeVariant {
  return current ?? initHomeVariant();
}

/** "?home=v1" when the visitor arrived with a QA override, so full loads keep it. */
export function homeQuery(): string {
  return qaOverride ? `?home=${qaOverride}` : "";
}
