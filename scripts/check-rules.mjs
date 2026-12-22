// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Compares the answer book and the yearly rates with the official pages they are based on.
//   node scripts/check-rules.mjs            report; exit 1 if something needs a person to look at it
//   node scripts/check-rules.mjs --offline  only the checks that need no internet (run on every change)
// A page that can't be reached is reported but isn't a failure: it says nothing about the rule.
import { readFileSync, writeFileSync } from "node:fs";
const read = (f) => JSON.parse(readFileSync(new URL("../" + f, import.meta.url), "utf8"));
const offline = process.argv.includes("--offline");
const book = read("api/v1/rules/de.json"), index = read("api/v1/index.json").countries.DE;
const today = process.env.TODAY || new Date().toISOString().slice(0, 10);
const problems = [], unreachable = [];

const ids = new Set();
for (const t of book.topics) {
  if (ids.has(t.id)) problems.push(`${t.id}: used twice`);
  ids.add(t.id);
  for (const l of ["en", "de"]) if (!t[l] || !t[l].q || !t[l].a) problems.push(`${t.id}: text missing (${l})`);
  if (!t.sources.length || t.sources.some((s) => !/^https:\/\//.test(s.url) || !s.expect.length)) problems.push(`${t.id}: needs a source and what to look for on it`);
  if (!offline && t.reviewBy < today) problems.push(`${t.id}: due for a review since ${t.reviewBy}`);
}
const y = Number(today.slice(0, 4)), need = today.slice(5, 7) === "12" ? [y, y + 1] : [y];
if (!offline) for (const n of need) {
  if (!index.years[n]) { problems.push(`Rates for ${n} are missing`); continue; }
  const r = read("api/v1/" + index.years[n]);
  if (r.status === "provisional" && n === y && today >= `${n}-02-01`) problems.push(`Rates for ${n} are still marked provisional: ${r.provisional.en}`);
}

if (!offline) {
  const plain = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&nbsp;|\u00a0/g, " ")
    .replace(/&auml;/g, "ä").replace(/&ouml;/g, "ö").replace(/&uuml;/g, "ü").replace(/&Uuml;/g, "Ü").replace(/&szlig;/g, "ß").replace(/&shy;|\u00ad/g, "").replace(/\s+/g, " ");
  const byUrl = new Map();
  for (const t of book.topics) for (const s of t.sources) { if (!byUrl.has(s.url)) byUrl.set(s.url, []); byUrl.get(s.url).push([t.id, s.expect]); }
  const jobs = [...byUrl];
  const work = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const [url, wants] = j;
      let text = null, why = "";
      for (let i = 0; i < 2 && text === null; i++) {
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "user-agent": "Mozilla/5.0 (compatible; rules-check)" } });
          if (res.status === 404 || res.status === 410) { problems.push(`${wants.map((w) => w[0]).join(", ")}: the source page is gone: ${url}`); text = ""; wants.length = 0; break; }
          if (!res.ok) { why = `HTTP ${res.status}`; continue; }
          const buf = Buffer.from(await res.arrayBuffer()), latin = /8859|1252/i.test((res.headers.get("content-type") || "") + buf.subarray(0, 1500).toString("latin1"));
          text = plain(new TextDecoder(latin ? "windows-1252" : "utf-8").decode(buf));
        } catch (e) { why = e.message; }
      }
      if (text === null) { unreachable.push(`${url} (${why})`); continue; }
      for (const [id, expect] of wants) for (const x of expect) if (!text.includes(x)) problems.push(`${id}: "${x}" is no longer on ${url}`);
    }
  };
  const all = jobs.length;
  await Promise.all([work(), work(), work(), work()]);
  if (unreachable.length > all / 2) problems.push(`Only ${all - unreachable.length} of ${all} source pages could be opened, so this check says little`);
}

const report = [
  problems.length ? "These rules need a person to check them:\n\n" + problems.map((p) => `- ${p}`).join("\n") : `All ${book.topics.length} answers still match their sources.`,
  unreachable.length ? "\nNot reachable this time (no conclusion):\n\n" + unreachable.map((p) => `- ${p}`).join("\n") : "",
].join("\n");
console.log(report);
if (process.env.REPORT) writeFileSync(process.env.REPORT, report + "\n");
process.exit(problems.length ? 1 : 0);
