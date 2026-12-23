// Verdiento service worker: lets the app open with no signal.
// App files: straight from this device, so the app opens at once even on a slow connection. Each release has a new
// number below; its files are fetched together in the background and used from then on, never mixed with old ones.
// Everything else (tax rates, for example): network first, the saved copy when offline.
// Supabase API calls are never cached: the app's outbox handles offline saving.
// Verdiento, its preview and Punchcard each get their own cache names, so they never clear each other's.
const SCOPE = self.registration.scope;
const FAMILY = new URL(SCOPE).pathname === "/app/" ? "verdiento-v" : SCOPE.includes("/paydial-preview/") ? "paydial-preview-v" : SCOPE.includes("/punchcard-preview/") ? "punchcard-preview-v" : SCOPE.includes("/paydial/") ? "paydial-v" : "punchcard-v";
const CACHE = FAMILY + "39";
const SHELL = [
  "./", "index.html", "style.css", "theme.js", "app.js", "config.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/icon.svg",
  "api/v1/de-payroll.js", "api/v1/answers.js", "api/v1/privacy.js", "api/v1/index.json", "api/v1/de/2026.json", "api/v1/de/2027.json", "api/v1/rules/de.json",
  "i18n.js", "demo.js", "assistant.js", "invoice.js", "vault.js", "bank.js", "payslip.js", "calc.js", "qr.js", "money.js", "plan.js", "landing.js", "vendor/supabase.js", "vendor/fonts/atkinson-next-latin.woff2", "vendor/fonts/atkinson-mono-latin.woff2",
];
const EXTRA = [ // nice to have offline; a failure here must not stop install
  "vendor/fonts/atkinson-next-latin-ext.woff2", "vendor/fonts/atkinson-mono-latin-ext.woff2", "legal.html",
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const fresh = (u) => new Request(u, { cache: "reload" }); // past the browser's own cache, which may be older
    await c.addAll(SHELL.map(fresh));
    await Promise.all(EXTRA.map((u) => c.add(fresh(u)).catch(() => {})));
    await self.skipWaiting();
  })());
});

// Tapping a notification brings the app to the front.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window" })).find((c) => c.url.startsWith(SCOPE));
    if (open) await open.focus(); else await self.clients.openWindow(SCOPE + "?do=money");
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(FAMILY) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Files that belong to a release. Tax rates (.json) are left out: they must be able to change between releases.
const PINNED = new Set([...SHELL, ...EXTRA].filter((u) => !u.endsWith(".json")).map((u) => new URL(u, SCOPE).pathname));

const cacheable = (url) =>
  url.origin === self.location.origin;

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!cacheable(url)) return; // Supabase and anything else: straight to network

  e.respondWith((async () => {
    if (PINNED.has(url.pathname)) {
      const hit = await (await caches.open(CACHE)).match(url.pathname, { ignoreSearch: true });
      if (hit) return hit;
    }
    try {
      const res = await fetch(req);
      if (res.ok || res.type === "opaque") {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === "navigate") return (await caches.match("index.html")) || Response.error();
      return Response.error();
    }
  })());
});
