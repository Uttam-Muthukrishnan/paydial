// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Makes dist/, the complete website for its own address, ready to upload: node scripts/build-site.mjs example.de
//   /      the project website (from verdiento/about/)
//   /app/  the app
// Only files visitors need go in. How to host it: docs/HOSTING.md. The project itself is not changed.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { domainToASCII, fileURLToPath } from "node:url";
import { svg } from "./qr.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = ["index.html", "legal.html", "style.css", "theme.js", "app.js", "i18n.js", "demo.js", "assistant.js", "invoice.js", "vault.js", "bank.js", "payslip.js", "calc.js", "qr.js", "money.js", "plan.js", "landing.js", "config.js", "manifest.webmanifest", "sw.js", "icons", "vendor", "api"];
const SITE = ["index.html", "about.css", "about.js", "chat.js", "chat-answers.js", "img"];

// The company that runs the server, for the privacy policy. Change it here if the website goes somewhere else.
const HOST = {
  de: "<li><b>Hetzner</b> (Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen) stellt die Website bereit und verarbeitet dabei Server-Protokolle. Serverstandort: Deutschland. Grundlage: Auftragsverarbeitungsvertrag (Art. 28 DSGVO) [mit Hetzner abschließen und hier bestätigen].</li>",
  en: "Hetzner Online GmbH, Germany (hosting; data processing agreement under Art. 28 GDPR [to be concluded and confirmed here])",
};

export function build(address, out = join(root, "dist")) {
  const domain = domainToASCII(String(address || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/^www\./i, "")).toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) throw new Error("Give the website's address, for example: node scripts/build-site.mjs example.de");
  const home = `https://${domain}/`;
  if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, ".htaccess"))) throw new Error(`${out} holds something else. Nothing was changed.`);
  rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, "app"), { recursive: true });

  const copy = (from, to) => cpSync(join(root, from), join(out, to), { recursive: true });
  for (const f of SITE) copy(`verdiento/about/${f}`, f);
  for (const f of APP) copy(f, `app/${f}`);
  const read = (f) => readFileSync(join(out, f), "utf8").replace(/\r\n/g, "\n"), write = (f, t) => { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), t); };
  // Every change must find its text. If the website is reworded, this stops instead of publishing something half changed.
  const change = (f, list) => { let t = read(f); for (const [a, b] of list) { if (!t.includes(a)) throw new Error(`${f} no longer contains: ${a.slice(0, 80)}`); t = t.replaceAll(a, b); } write(f, t); };

  // The privacy policy names the new host. Fields that are still empty keep search engines away.
  change("app/legal.html", [
    [/^ *<li><b>GitHub Pages<\/b>.*$/m.exec(read("app/legal.html"))?.[0].trim() ?? "<li><b>GitHub Pages</b>", HOST.de],
    ["GitHub Inc. (hosting; EU-US Data Privacy Framework)", HOST.en],
    ['href=".well-known/security.txt"', 'href="../.well-known/security.txt"'],
  ]);
  const legal = read("app/legal.html").replace(/<!--[\s\S]*?-->/g, "");
  write("app/legal.html", legal.replace(/\n\s*\n(\s*\n)+/g, "\n\n"));
  const blanks = [...new Set([...legal.matchAll(/\[[^\]<]{3,120}\]/g)].map((m) => m[0]))], ready = !blanks.length;

  change("index.html", [
    ["../../", "app/"],
    ["https://uttam-muthukrishnan.github.io/paydial-preview/verdiento/about/", home],
    ['src="img/qr-live.svg"', 'src="img/qr.svg"'],
    ['  <meta name="robots" content="noindex">\n', ready ? `  <link rel="canonical" href="${home}">\n` : '  <meta name="robots" content="noindex">\n'],
  ]);
  change("about.css", [["../../", "app/"]]);
  change("about.js", [["../../", "app/"], ['  if (location.pathname.includes("/paydial-preview/")) $("#qr").src = "img/qr-preview.svg";\n', ""]]);
  change("chat.js", [["../../", "app/"]]);
  change("chat-answers.js", [ // true on GitHub, no longer true here
    [" The version that is live today is still called Paydial.", ""], [" Die Version, die heute online ist, heißt noch Paydial.", ""],
    [", in the preview version of the app.", "."], [", in der Vorschauversion der App.", "."],
  ]);
  change("app/index.html", [['href="verdiento/about/"', 'href="../"']]);
  for (const f of ["img/qr-live.svg", "img/qr-preview.svg"]) rmSync(join(out, f));
  write("img/qr.svg", svg(`${home}app/?demo`));

  const fill = (t) => t.replaceAll("{{domain}}", domain).replaceAll("{{pattern}}", domain.replaceAll(".", "\\."));
  const mine = (f) => fill(readFileSync(join(root, f), "utf8").replace(/\r\n/g, "\n"));
  write(".htaccess", mine("hosting/htaccess")); write("404.html", mine("hosting/404.html")); write("404.css", mine("hosting/404.css"));
  write(".well-known/security.txt", mine(".well-known/security.txt").replace(/^Canonical: .*$/m, `Canonical: ${home}.well-known/security.txt`));
  write("robots.txt", ready ? `User-agent: *\nAllow: /\n\nSitemap: ${home}sitemap.xml\n` : "# Not ready yet: the legal notice has empty fields.\nUser-agent: *\nDisallow: /\n");
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["", "app/", "app/legal.html"].map((p) => `  <url><loc>${home}${p}</loc></url>`).join("\n")}\n</urlset>\n`);

  const files = readdirSync(out, { recursive: true }).map((f) => join(out, f)).filter((f) => statSync(f).isFile());
  return { domain, home, out, blanks, ready, files: files.map((f) => relative(out, f).split(sep).join("/")).sort(), size: files.reduce((s, f) => s + statSync(f).size, 0) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const r = build(process.argv[2]);
    console.log(`${r.files.length} files, ${(r.size / 1048576).toFixed(1)} MB, for ${r.home}\nUpload everything inside dist/ (with the hidden files .htaccess and .well-known).`);
    if (!r.ready) console.log(`\nNOT READY TO PUBLISH. The legal notice needs these fields filled in (legal.html), search engines stay blocked until then:\n${r.blanks.map((b) => `  ${b}`).join("\n")}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
