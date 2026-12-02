/* Shared by the React editorial home and the lightweight gallery client. */
(() => {
  const node = document.getElementById("homepage-experiment");
  if (!node) return;
  const config = JSON.parse(node.textContent);
  const qaLocation = () => new URL(location.href).searchParams.has("home") || location.pathname === "/earlier";
  if (!(config.privacyEligible ?? config.eligible) || navigator.doNotTrack === "1" || navigator.globalPrivacyControl) return;
  let active = !!config.eligible && !!config.ticket && !config.optedOut, exposed = !config.home;
  let optedOut = !!config.optedOut;
  let viewed = false;
  const trackView = () => {
    if (viewed || !active || !config.home || qaLocation()) return;
    viewed = true;
    try {
      const result = window.umami?.track("home_viewed", {
        site_version: config.visual,
        home_variant: config.assignment,
      });
      if (result) void Promise.resolve(result).catch(() => {});
    } catch { /* Optional diagnostics, never the experiment's denominator. */ }
  };
  const pending = new Set();
  const acknowledged = new Set();
  const storage = {
    get() { try { return localStorage.getItem("bg_home_consent"); } catch { return "unavailable"; } },
    set(v) { try { localStorage.setItem("bg_home_consent", v); } catch { /* Server opt-out cookie is authoritative. */ } },
  };
  const send = async kind => {
    if (qaLocation()) throw Error("QA traffic is excluded");
    const result = await fetch("/__experiment/events", { method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json" }, keepalive: true,
      body: JSON.stringify({ kind, ticket: config.ticket }) });
    if (!result.ok) throw Error("Collector unavailable");
    return (await result.json()).accepted;
  };
  // Keep failed outcomes in memory only, retry on online/visibility. Never block a link.
  let flushing = false;
  async function flush() {
    if (!active || flushing) return;
    flushing = true;
    try {
      if (!exposed) { await send("expose"); exposed = true; }
      trackView();
      for (const kind of [...pending]) {
        await send(kind); pending.delete(kind); acknowledged.add(kind);
      }
    } catch { /* Best-effort retry, not a claim that delivery succeeded. */ }
    finally { flushing = false; }
  }
  const settings = document.createElement("details");
  settings.style.cssText = "margin:12px;font:12px/1.6 system-ui;color:inherit";
  const summary = document.createElement("summary");
  summary.textContent = "Privacy settings";
  summary.style.cssText = "cursor:pointer;text-decoration:underline";
  const description = document.createElement("p");
  description.textContent = "A first-party cookie keeps your homepage version consistent for 30 days. The comparison measures contact, résumé and work clicks, without collecting IPs. Records expire after 90 days.";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const preferences = document.createElement("button");
  preferences.type = "button";
  preferences.style.cssText = "padding:6px 10px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer";
  const renderPreference = () => {
    status.textContent = optedOut ? "Homepage comparison: off for this browser." : "Homepage comparison: enabled for this browser.";
    preferences.textContent = optedOut ? "Enable homepage measurement" : "Opt out of homepage measurement";
  };
  renderPreference();
  settings.append(summary); settings.append(description); settings.append(status); settings.append(preferences);
  (document.querySelector("footer") || document.body).append(settings);
  let withdrawing = false;
  async function withdraw() {
    if (withdrawing) return;
    // Stop new outcomes immediately, including while an exposure is in flight.
    active = false; pending.clear(); storage.set("no"); withdrawing = true;
    try {
      // Drain the only possible outstanding flush before deleting its record.
      while (flushing) await new Promise(resolve => setTimeout(resolve, 25));
      await send("withdraw");
      optedOut = true; renderPreference();
    } catch {
      status.textContent = "Measurement paused. Could not erase the previous record yet.";
      preferences.textContent = "Retry opt-out";
    }
    finally { withdrawing = false; }
  }
  preferences.onclick = async () => {
    if (!optedOut) { void withdraw(); return; }
    preferences.disabled = true;
    try {
      await send("enable"); storage.set("yes");
      // Clearing the HttpOnly opt-out requires a new server-rendered assignment.
      location.reload();
    } catch {
      status.textContent = "Could not enable measurement. Please retry.";
      preferences.disabled = false;
    }
  };
  // Honour a previous visitor choice, including choices made under the old prompt.
  if (!optedOut && storage.get() === "no") void withdraw();
  if (active) void flush();
  document.addEventListener("click", event => {
    if (!event.isTrusted || event.button !== 0 || !(event.target instanceof Element)) return;
    qualify(event.target.closest("a[href]"));
  }, true);
  document.addEventListener("auxclick", event => {
    if (event.isTrusted && event.button === 1 && event.target instanceof Element) qualify(event.target.closest("a[href]"));
  }, true);
  function qualify(link) {
    if (!active || !link || qaLocation()) return;
    const href = link.getAttribute("href") || "";
    let kind = link.dataset.experimentAction;
    if (!kind && href.startsWith("mailto:")) kind = "contact";
    if (!kind && (link.hasAttribute("download") || /\.pdf(?:$|[?#])/i.test(href))) kind = "resume";
    if (!kind) {
      const target = new URL(href, location.href);
      if (target.origin === location.origin && /^\/(?:work\/[^/]+|audible|rategain|fubo|cornell)$/.test(target.pathname)) kind = "explore";
      // External projects qualify only inside intentional work/project cards.
      if (link.closest("#work, #projects") && /^https?:/.test(target.protocol) && !href.startsWith("#")) kind = "explore";
    }
    if (["contact", "resume", "explore"].includes(kind) && !acknowledged.has(kind)) {
      pending.add(kind); void flush();
    }
  }
  addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void flush(); });
  const retry = setInterval(() => { if (pending.size || !exposed) void flush(); }, 10000);
  addEventListener("pagehide", () => clearInterval(retry), { once: true });
})();
