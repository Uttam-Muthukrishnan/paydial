// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// The website for its own address (scripts/build-site.mjs): is everything in it, nothing too much, and does it work there?
// node tests/own-site.test.mjs
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { build } from "../scripts/build-site.mjs";
import { qr } from "../scripts/qr.mjs";
import { rulesAt, sites } from "../supabase/functions/ask/shared.mjs";
import { start, wait } from "./browser.mjs";

let n = 0, failed = 0;
const check = async (name, fn) => { try { await fn(); n++; console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${String(e.stack || e).split("\n").slice(0, 6).join("\n     ")}`); } };
const tmp = mkdtempSync(join(tmpdir(), "own-site-")), out = join(tmp, "dist");
const site = build("https://www.Verdiento.example/", out), read = (f) => readFileSync(join(out, f), "utf8");
const TEXT = site.files.filter((f) => /\.(html|css|js|json|svg|txt|xml|webmanifest)$|htaccess$/.test(f) && !f.includes("vendor/"));

await check("only what visitors need is inside", () => {
  const known = /^(index\.html|about\.(css|js)|chat(-answers)?\.js|404\.(html|css)|robots\.txt|sitemap\.xml|\.htaccess|\.well-known\/security\.txt|img\/[a-z-]+\.(webp|png|svg)|app\/([a-z0-9]+\.(html|css|js)|manifest\.webmanifest|icons\/[a-z0-9-]+\.(png|svg)|vendor\/[\w-]+\.(js|txt)|vendor\/fonts\/[\w-]+\.(woff2|txt)|api\/v1\/[\w/-]+\.(js|json)))$/;
  assert.deepEqual(site.files.filter((f) => !known.test(f)), []); assert.ok(site.size < 3e6);
});
await check("no address from before is left", () => {
  const left = TEXT.flatMap((f) => [...read(f).matchAll(/uttam-muthukrishnan\.github\.io[^"'\s<]*|paydial-preview\/[^"'\s<]*|\{\{\w+\}\}/g)].map((m) => `${f}: ${m[0]}`));
  // The app knows its three addresses on GitHub to keep their data apart, and config.js names the phone apps' one.
  assert.deepEqual(left.filter((l) => !/^app\/(app|sw|config)\.js: /.test(l)), []);
  assert.doesNotMatch(read("chat-answers.js"), /Paydial|preview version|Vorschauversion/);
});
await check("every file a page asks for exists", () => {
  const missing = [];
  for (const f of site.files.filter((x) => /\.(html|css)$/.test(x))) for (const [, a, b] of read(f).matchAll(/(?:href|src)="([^"#]+)(?:#[^"]*)?"|url\(([^)#]+)\)/g)) {
    const to = (a || b).replace(/\?.*$/, ""); if (/^(https?|mailto|data):/.test(to) || !to) continue;
    const p = to.startsWith("/") ? to.slice(1) : posix.join(posix.dirname(f), to);
    if (!existsSync(join(out, /(^$|\/$|^\.\/?$)/.test(p) ? join(p, "index.html") : p))) missing.push(`${f}: ${to}`);
  }
  assert.deepEqual(missing, []);
});
await check("empty fields in the legal notice keep search engines away", () => {
  const open = /\[Vorname Nachname\]/.test(readFileSync(new URL("../legal.html", import.meta.url), "utf8"));
  if (open) { assert.equal(site.ready, false); assert.match(read("index.html"), /content="noindex"/); assert.match(read("robots.txt"), /Disallow: \/\n/); }
  if (site.ready) { assert.doesNotMatch(read("index.html"), /noindex/); assert.match(read("index.html"), /rel="canonical" href="https:\/\/verdiento\.example\/"/); assert.match(read("robots.txt"), /Sitemap: https:\/\/verdiento\.example\/sitemap\.xml/); }
  assert.match(read("app/legal.html"), /Hetzner Online GmbH/); assert.doesNotMatch(read("app/legal.html"), /GitHub Pages|GitHub Inc|TO DO/);
});
await check("the server's rules name this address only", () => {
  const t = read(".htaccess"); assert.match(t, /!\^verdiento\\\.example\$/); assert.match(t, /https:\/\/verdiento\.example%\{REQUEST_URI\}/);
  assert.match(read(".well-known/security.txt"), /Canonical: https:\/\/verdiento\.example\/\.well-known\/security\.txt/);
});
await check("a wrong address or a folder with something else in it is refused", () => {
  for (const bad of ["", "verdiento", "a b.de", "x.de\" onclick", "-a.de"]) assert.throws(() => build(bad, join(tmp, "no")), /address/);
  assert.equal(build("https://Müller-Test.example/app/?x", join(tmp, "u")).domain, "xn--mller-test-9db.example");
  const other = join(tmp, "other"); build("a.example", other); rmSync(join(other, ".htaccess")); writeFileSync(join(other, "mine.txt"), "keep");
  assert.throws(() => build("a.example", other), /something else/); assert.equal(readFileSync(join(other, "mine.txt"), "utf8"), "keep");
});
await check("the QR code maker draws the two codes made before exactly the same", () => {
  for (const [f, u] of [["qr-live", "https://uttam-muthukrishnan.github.io/paydial/?demo"], ["qr-preview", "https://uttam-muthukrishnan.github.io/paydial-preview/?demo"]]) {
    const t = readFileSync(new URL(`../verdiento/about/img/${f}.svg`, import.meta.url), "utf8"), size = +/viewBox="0 0 (\d+)/.exec(t)[1] - 8, g = Array.from({ length: size }, () => Array(size).fill(false)); let x = 0, y = 0;
    for (const [, c, a] of /stroke="#000000" d="([^"]+)"/.exec(t)[1].matchAll(/([Mmh])([^Mmh]+)/g)) { const [p, q] = a.split(" ").map(Number); if (c === "h") { for (let i = 0; i < p; i++) g[Math.floor(y) - 4][x + i - 4] = true; x += p; } else { x = c === "M" ? p : x + p; y = c === "M" ? q : y + q; } }
    assert.deepEqual(qr(u), g);
  }
  assert.throws(() => qr("x".repeat(107)), /too long/); assert.match(read("img/qr.svg"), /viewBox="0 0 \d+ \d+"/);
});
await check("the server functions accept the new address once it is set, and nobody else", () => {
  const first = "https://uttam-muthukrishnan.github.io";
  assert.deepEqual(sites(undefined), [first]); assert.deepEqual(sites("https://Verdiento.example"), ["https://verdiento.example", first]);
  for (const bad of ["*", "http://verdiento.example", "https://verdiento.example/", "https://*.example.de", "null"]) assert.deepEqual(sites(bad), [first]);
  assert.equal(rulesAt(""), `${first}/paydial/api/v1/`); assert.equal(rulesAt("https://verdiento.example"), "https://verdiento.example/app/api/v1/");
  assert.ok(existsSync(join(out, "app/api/v1/rules/de.json")));
});

// The same security headers the server sends (hosting/htaccess), so anything they would block shows up here.
const headers = Object.fromEntries([...read(".htaccess").matchAll(/^ {2}Header always set ([\w-]+) "(.*)"$/gm)].map((m) => [m[1].toLowerCase(), m[2]]));
const b = await start({ folder: out, headers });
const open = async (name, opts, fn) => check(name, async () => { const p = await b.page(opts); try { await fn(p); assert.deepEqual(p.errors, []); assert.deepEqual(await p.eval(() => [window, ...[...document.querySelectorAll("iframe")].map((f) => f.contentWindow)].flatMap((w) => w.performance.getEntriesByType("resource")).filter((r) => r.responseStatus >= 400).map((r) => r.name)), []); } finally { await p.close(); } });
try {
  await open("the website opens with the live app in its phone", { path: "/", width: 1440, height: 900 }, async (p) => {
    // Scrolling before the design has loaded ends far below the phone, and the app in it only starts when it is near.
    await p.until(() => document.readyState === "complete" && document.querySelector("#qr"), 15000); await p.eval(() => document.querySelector("#product").scrollIntoView({ behavior: "instant" }));
    await p.until(() => document.querySelector("#phone iframe")?.contentDocument?.querySelector(".next-pay b")?.textContent.includes("€"), 15000);
    assert.deepEqual(await p.eval(() => [document.querySelector("#qr").getAttribute("src"), document.querySelector("[data-demo]").getAttribute("href"), document.fonts.check('16px "Atkinson Hyperlegible Next"')]), ["img/qr.svg", "app/?demo", true]);
  });
  await open("the app keeps its data and offline copy under its own name, and links back to the website", { path: "/app/" }, async (p) => {
    await p.until(async () => (await caches.keys()).length && navigator.serviceWorker.controller, 15000);
    const r = await p.eval(async () => { const [k] = await caches.keys(); return { k, all: (await (await caches.open(k)).keys()).length, form: !!document.querySelector("#signInForm"), back: [...document.querySelectorAll("a")].some((a) => a.pathname === "/"), strip: !!document.querySelector(".preview-banner") }; });
    assert.match(r.k, /^verdiento-v\d+$/); assert.ok(r.all >= 25); assert.ok(r.form && r.back && !r.strip);
    b.down(true); try { await p.reload(); await p.until(() => document.querySelector("#signInForm"), 8000); } finally { b.down(false); }
  });
  await open("the legal page and the page for wrong addresses", { path: "/app/legal.html", lang: "de" }, async (p) => {
    await p.until(() => document.querySelector("#impressum")); assert.match(await p.text("#datenschutz"), /Hetzner Online GmbH/);
    await p.call("Page.navigate", { url: `${b.base}/some/where/else` }); await p.until(() => document.body.classList.contains("lost")); await wait(300);
    assert.deepEqual(await p.eval(() => [getComputedStyle(document.body).backgroundColor, document.querySelector("img").naturalWidth > 0, document.documentElement.scrollWidth <= innerWidth]), ["rgb(0, 0, 0)", true, true]);
    if (process.env.SHOTS) await p.shot(join(process.env.SHOTS, "own-404.png"));
  });
} finally { await b.stop(); rmSync(tmp, { recursive: true, force: true }); }
console.log(`${n} checks of the website for its own address passed${failed ? `, ${failed} FAILED` : ""}.`); process.exit(failed ? 1 : 0);
