/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Light or dark. The app is dark unless you choose light; the choice stays on this device.
   Loaded before the page is drawn, so it never flashes in the wrong colours. */
(function () {
  "use strict";
  const KEY = "verdiento.theme", root = document.documentElement;
  const COLORS = { dark: "#0F0D1E", light: "#F2F0FA" };
  let now = "dark";
  try { if (localStorage.getItem(KEY) === "light") now = "light"; } catch { /* private mode */ }
  function apply() {
    root.dataset.theme = now;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = COLORS[now];
    document.querySelectorAll("[data-theme-switch]").forEach((b) => b.setAttribute("aria-pressed", String(now === "light")));
    // In the phone app, the clock and battery at the top must stay readable too.
    const bar = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StatusBar;
    if (bar && bar.setStyle) Promise.resolve(bar.setStyle({ style: now === "dark" ? "DARK" : "LIGHT" })).catch(() => {});
  }
  apply();
  document.addEventListener("DOMContentLoaded", apply);
  document.addEventListener("click", (e) => {
    if (!(e.target.closest && e.target.closest("[data-theme-switch]"))) return;
    now = now === "dark" ? "light" : "dark";
    try { localStorage.setItem(KEY, now); } catch { /* ignore */ }
    apply();
  });
})();
