// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Opens the app in a real browser with no window (Chrome or Edge) against the fake server in .dev/test.html.
// No packages needed: it talks to the browser over its own debugging protocol. Used by ui.test.mjs.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = normalize(join(fileURLToPath(import.meta.url), "..", ".."));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let down = false; // the server "can't be reached"
function serve(root, headers) {
  return new Promise((ok) => {
    const s = createServer((req, res) => {
      if (down) { req.socket.destroy(); return; }
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const file = normalize(join(root, p));
      if (!file.startsWith(root.replace(/[\\/]$/, "") + sep) || !existsSync(file)) { const page = join(root, "404.html"), own = existsSync(page); res.writeHead(404, own ? { "content-type": TYPES[".html"] } : {}); res.end(own ? readFileSync(page) : ""); return; }
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store", ...headers });
      res.end(readFileSync(file));
    });
    s.listen(0, "127.0.0.1", () => ok(s));
  });
}

const BROWSERS = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"];

// TEST_DAY=2027-01-05 runs everything as if it were that day, to see a new year before it comes.
const DAY = process.env.TEST_DAY, CLOCK = DAY ? `{const R=Date,off=${new Date(DAY + "T12:00:00") - Date.now()};globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off);}static now(){return R.now()+off;}};}` : "";
if (CLOCK) new Function(CLOCK)();

/** Serves the project, or another folder with the headers its host would send. */
export async function start({ folder = root, headers = {} } = {}) {
  const exe = BROWSERS.find((p) => p && existsSync(p));
  if (!exe) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
  const server = await serve(folder, headers);
  const base = `http://localhost:${server.address().port}`;
  const dir = mkdtempSync(join(tmpdir(), "paydial-ui-"));
  const proc = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
  const portFile = join(dir, "DevToolsActivePort");
  const ready = () => existsSync(portFile) && readFileSync(portFile, "utf8").includes("/devtools/");
  for (let i = 0; i < 400 && !ready(); i++) await wait(100); // a busy machine can need a while to start it
  if (!ready()) { proc.kill(); server.close(); throw new Error("The browser didn't start within 40 seconds."); }
  const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(), handlers = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { ok, no } = pending.get(d.id); pending.delete(d.id); d.error ? no(new Error(d.error.message)) : ok(d.result); }
    else handlers.forEach((h) => h(d));
  };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => { const n = ++id; pending.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });

  // A fresh page with its own storage. `seed` is what the fake server and this device already hold.
  async function page({ width = 390, height = 844, lang = "en", dark = false, calm = false, seed = {}, query = "", path = "/.dev/test.html", touch = width < 700 } = {}) {
    const { browserContextId } = await call("Target.createBrowserContext");
    const { targetId } = await call("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const c = (m, p) => call(m, p, sessionId);
    const errors = [];
    handlers.push((d) => {
      if (d.sessionId !== sessionId) return;
      if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value || a.description).join(" "));
      if (d.method === "Page.javascriptDialogOpening") { p.dialogs.push(d.params.message); c("Page.handleJavaScriptDialog", { accept: p.accept }); }
    });
    await c("Page.enable"); await c("Runtime.enable");
    await c("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: touch ? 2 : 1, mobile: touch });
    await c("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: calm ? "reduce" : "no-preference" }] });
    if (CLOCK) await c("Page.addScriptToEvaluateOnNewDocument", { source: CLOCK });
    await c("Page.addScriptToEvaluateOnNewDocument", { source: `if(!localStorage.getItem("seeded")){const s=${JSON.stringify({ seeded: true, "paydial.lang": undefined, ...seed })};for(const k in s)localStorage.setItem(k,JSON.stringify(s[k]));localStorage.setItem("paydial.lang",${JSON.stringify(lang)});}` });
    const p = {
      errors, dialogs: [], accept: true, call: c,
      async eval(fn, ...args) {
        const src = typeof fn === "string" ? fn : `(${fn})(...${JSON.stringify(args)})`;
        const r = await c("Runtime.evaluate", { expression: src, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      async until(fn, ms = 6000, ...args) {
        const end = Date.now() + ms;
        for (;;) { const v = await p.eval(fn, ...args); if (v) return v; if (Date.now() > end) throw new Error(`Waited ${ms} ms for ${fn}`); await wait(50); }
      },
      async click(sel) { // a real pointer click in the middle of the element, so anything covering it is noticed
        const at = await p.eval((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: "center", behavior: "instant" }); const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return { x, y, ok: !!top && (top === e || e.contains(top) || top.contains(e)), top: top && (top.id || top.className) }; }, sel);
        if (!at) throw new Error(`No ${sel}`);
        if (!at.ok) throw new Error(`${sel} is covered by ${at.top}`);
        for (const type of ["mousePressed", "mouseReleased"]) await c("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
      },
      key: async (key, extra = {}) => { for (const type of ["keyDown", "keyUp"]) await c("Input.dispatchKeyEvent", { type, key, ...extra }); },
      text: (sel) => p.eval((s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel),
      async shot(file, full = false) { const r = await c("Page.captureScreenshot", { format: "png", captureBeyondViewport: full, ...(full ? { clip: { x: 0, y: 0, width, height: await p.eval(() => document.documentElement.scrollHeight), scale: 1 } } : {}) }); writeFileSync(file, Buffer.from(r.data, "base64")); },
      reload: async () => { await c("Page.reload"); await wait(300); },
      close: () => call("Target.disposeBrowserContext", { browserContextId }),
    };
    await c("Page.navigate", { url: `${base}${path}${query}` });
    return p;
  }
  return {
    page, base, down: (on) => { down = on; },
    async stop() { try { await call("Browser.close"); } catch {} server.close(); await wait(400); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} },
  };
}

// A made-up person with two jobs and seven months of shifts.
export function person({ active = false, currency = "EUR", now = new Date() } = {}) {
  const id = "11111111-1111-4111-8111-111111111111", email = "test@example.com";
  const pad = (n) => String(n).padStart(2, "0"), ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const jobs = [["a0000000-0000-4000-8000-000000000001", "Warehouse", 15.5], ["a0000000-0000-4000-8000-000000000002", "Restaurant", 13.9]]
    .map(([jid, name, rate], i) => ({ id: jid, user_id: id, name, rate, color: i, archived: false, sort: i }));
  const shifts = [];
  for (let back = 0; back < 200; back += 3) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back), j = jobs[(back / 3) % 3 === 2 ? 1 : 0];
    shifts.push({ id: `b0000000-0000-4000-8000-${String(back).padStart(12, "0")}`, user_id: id, job_id: j.id, date: ymd(d), start_time: j.sort ? "17:00" : "08:00", end_time: j.sort ? "22:00" : "14:30", break_min: j.sort ? 0 : 30, rate: j.rate, note: back % 9 ? "" : "Inventory" });
  }
  const user = { id, email };
  return {
    mockdb: { shifts, jobs, settings: [{ user_id: id, name: "Alex", rate: 15.5, currency, active_start: active ? new Date(now - 2 * 3600000).toISOString() : null, active_job_id: active ? jobs[0].id : null }], users: { [email]: { id, password: "Test-only-1", confirmed: true } } },
    mocksession: { user, aal: "aal1" },
  };
}
