// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Copies the website into www/, the folder the Android and iOS apps are built from.
// The website itself needs no build: GitHub Pages serves the repository files as they are.
// The apps get the same files, minus what only a website needs (the service worker) or
// what is only for development (.dev, tests, docs).
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "www");
const files = [
  "index.html", "legal.html", "style.css", "theme.js", "app.js", "i18n.js", "demo.js", "assistant.js", "invoice.js", "vault.js", "bank.js", "payslip.js", "calc.js", "qr.js", "money.js", "plan.js", "landing.js", "config.js", "manifest.webmanifest",
  "icons", "vendor", "api",
];

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of files) {
  const from = join(root, f);
  if (!existsSync(from)) { console.error(`Missing ${f}`); process.exit(1); }
  cpSync(from, join(out, f), { recursive: true });
}
console.log(`Copied ${files.length} items to www/`);
