(() => {
  "use strict";

  // Public IDs only. An empty or invalid ID keeps that provider unavailable.
  const GA4_ID = "G-DTL62WPNNV";
  const METRICA_ID = "116166895";
  const origin = "https://den-2020.github.io";
  const base = "/profit-calc/";
  const pages = ["", "index.html", "spot.html", "perp.html", "invest.html", "strategy.html"];
  const validPage = path => pages.some(name => path === base + name);
  const privacySignal = () => navigator.globalPrivacyControl === true ||
    [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack].some(v => /^(1|yes)$/i.test(v));
  const ids = {
    google: /^G-[A-Z0-9]{6,20}$/.test(GA4_ID) ? GA4_ID : "",
    yandex: /^[1-9]\d{0,11}$/.test(METRICA_ID) ? METRICA_ID : ""
  };
  if (location.origin !== origin || (!ids.google && !ids.yandex)) return;

  // Providers run only in a separate, opaque frame with no access to calculator
  // fields, the parent URL, or any of the site's shared localStorage keys.
  if (location.pathname === base + "analytics-frame.html") {
    if (window === top || window.origin !== "null" || document.referrer ||
        location.search || location.hash || privacySignal()) return;
    window.addEventListener("message", event => {
      if (event.origin !== origin || event.source !== parent || privacySignal()) return;
      const { provider, path } = event.data || {};
      if (!validPage(path)) return;
      const url = origin + path;
      if (provider === "yandex" && ids.yandex) {
        // Only a single pageview is allowed. No Yandex SDK, ad pixel or form listeners.
        const features = {
          webvisor: false, clickmap: false, trackLinks: false, trackHash: false,
          formAnalytics: false, autoGoals: false, ecommerce: false
        };
        if (Object.values(features).some(Boolean)) return;
        const pixel = "https://mc.yandex.ru/watch/" + ids.yandex + "?page-url=" + encodeURIComponent(url);
        // Never retry on a CORS error. The initial GET may already have reached the counter.
        window.fetch(pixel, {
          mode: "cors", credentials: "omit", redirect: "error",
          referrerPolicy: "no-referrer", cache: "no-store"
        }).catch(() => {});
        return;
      }
      if (provider === "google" && ids.google) {
        // In the opaque sandbox the native accessor throws. Never expose or store cookies.
        Object.defineProperty(document, "cookie", { get: () => "", set: () => {} });
        // Cookieless GA4 may use the frame URL even with page_location set.
        // Set only this frame's address to the allowlisted page, without navigating.
        try { history.replaceState(null, "", url); } catch { return; }
        if (location.href !== url) return;
        const tag = document.createElement("script");
        tag.referrerPolicy = "no-referrer";
        window.dataLayer = [];
        function gtag() { window.dataLayer.push(arguments); }
        gtag("consent", "default", {
          ad_storage: "denied", ad_user_data: "denied",
          ad_personalization: "denied", analytics_storage: "denied"
        });
        gtag("set", { send_page_view: false, page_location: url, page_referrer: "" });
        gtag("js", new Date());
        gtag("config", ids.google, {
          send_page_view: false, page_location: url, page_referrer: "",
          page_title: "ProfitCalc", ignore_referrer: true,
          allow_google_signals: false, allow_ad_personalization_signals: false
        });
        gtag("event", "page_view", { send_to: ids.google, page_location: url, page_referrer: "" });
        tag.src = "https://www.googletagmanager.com/gtag/js?id=" + ids.google;
        document.head.append(tag);
      }
    }, { once: true });
    return;
  }

  if (window !== top || !validPage(location.pathname) || document.getElementById("pc-privacy")) return;
  const key = "profit-calc:analytics:v1";
  const path = location.pathname === base + "index.html" ? base : location.pathname;
  const panel = document.createElement("details");
  panel.id = "pc-privacy";
  panel.innerHTML = `
    <summary>Analytics settings</summary>
    <p>Optional page counts help us see which calculators are used. Selected providers
    receive the page name, IP address and browser details.
    Calculator entries and results stay out of analytics.</p>
    <p>Choices are saved in this browser. Uncheck a provider and save to stop sharing.</p>
    <label><input type="checkbox" name="google" autocomplete="off"> Google Analytics</label>
    <label><input type="checkbox" name="yandex" autocomplete="off"> Yandex Metrica</label>
    <div><button type="button" value="save">Save choices</button>
    <button type="button" value="reject">Reject all</button></div>
    <p role="status"></p>`;
  document.querySelector("main").append(panel);
  const inputs = panel.querySelectorAll("input");
  const status = panel.querySelector("[role=status]");
  const frames = new Map();

  function apply(choice, message) {
    const blocked = privacySignal() || !validPage(location.pathname);
    for (const input of inputs) {
      const provider = input.name;
      input.disabled = blocked || !ids[provider];
      input.checked = !input.disabled && choice?.[provider] === ids[provider];
      if (!input.checked) {
        frames.get(provider)?.remove();
        frames.delete(provider);
      } else if (!frames.has(provider)) {
        const frame = document.createElement("iframe");
        frame.hidden = true;
        frame.title = "Optional analytics";
        frame.setAttribute("sandbox", "allow-scripts");
        frame.referrerPolicy = "no-referrer";
        frame.credentialless = true;
        frame.src = base + "analytics-frame.html";
        frame.addEventListener("load", () => {
          if (frames.get(provider) !== frame || privacySignal() || !validPage(location.pathname)) return;
          // A sandboxed frame has an opaque origin. Send only the public page path and provider.
          frame.contentWindow.postMessage({ provider, path }, "*");
        }, { once: true });
        frames.set(provider, frame);
        document.body.append(frame);
      }
    }
    status.textContent = (message || "") + (blocked ? "Your browser privacy signal keeps analytics off." :
      frames.size ? "Your selected providers are enabled." : "Analytics is off.");
  }

  function restore() {
    try {
      apply(JSON.parse(localStorage.getItem(key)));
    } catch {
      apply(null, "Saved choices could not be read. ");
    }
  }

  for (const button of panel.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      const choice = {};
      for (const input of inputs) {
        choice[input.name] = button.value === "save" && input.checked &&
          !privacySignal() ? ids[input.name] : false;
      }
      try {
        localStorage.setItem(key, JSON.stringify(choice));
      } catch {
        try { localStorage.removeItem(key); } catch { /* Storage is unavailable. */ }
        apply(null, "Could not save your choices. ");
        return;
      }
      apply(choice, "Choices saved. ");
    });
  }
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", restore);
  window.addEventListener("focus", () => { if (privacySignal()) apply(null); });
  document.addEventListener("visibilitychange", () => { if (privacySignal()) apply(null); });
  restore();
})();
