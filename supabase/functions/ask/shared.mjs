// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// What the app's assistant ("ask") and the website's chat ("site-chat") have in common on the server.
import { answer, digest } from "./core.mjs";

const FIRST = "https://uttam-muthukrishnan.github.io";

/** The websites that may ask. After a move, the new address goes into the secret SITE_ORIGINS ("https://example.de"); no code changes. */
const moved = (setting) => String(setting || "").toLowerCase().split(/[\s,]+/).filter((o) => /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(o));
export const sites = (setting) => [...moved(setting), FIRST];
/** Where the rules are: on the website's own address the app is at /app/ (docs/HOSTING.md). */
export const rulesAt = (setting) => (moved(setting)[0] ? `${moved(setting)[0]}/app` : `${FIRST}/paydial`) + "/api/v1/";

// The same files the app uses, so a new year or a corrected rule reaches the AI without a new deployment.
let known = { at: 0, rates: [], topics: [] };
export async function knowledge(year, setting) {
  if (Date.now() - known.at < 3600_000) return known;
  const get = async (p) => { const r = await fetch(rulesAt(setting) + p, { signal: AbortSignal.timeout(4000) }); if (!r.ok) throw new Error(p); return r.json(); };
  try {
    const [book, index] = await Promise.all([get("rules/de.json"), get("index.json")]);
    const years = index.countries.DE.years;
    const files = await Promise.all([year, year + 1].filter((y) => years[y]).map((y) => get(years[y])));
    known = { at: Date.now(), ...digest(files, book) };
  } catch { /* keep the last copy; the AI still searches the official pages */ }
  return known;
}

/** The request's JSON, read piece by piece and given up as soon as it's too long. What the sender says about the length isn't trusted. */
export async function smallJson(req, max = 60_000) {
  const parts = []; let size = 0;
  for (const reader = req.body ? req.body.getReader() : null; reader;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.length; if (size > max) { await reader.cancel().catch(() => {}); throw new RangeError("too_long"); }
    parts.push(value);
  }
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return JSON.parse(new TextDecoder().decode(all));
}

export const berlinDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now);

/** The answer as a stream of JSON lines. When the reader leaves, the question to Claude is stopped too. */
export function answerStream({ name, ...rest }) {
  const gone = new AbortController(), enc = new TextEncoder();
  return new ReadableStream({
    async start(out) {
      const send = (m) => { try { out.enqueue(enc.encode(JSON.stringify(m) + "\n")); } catch { /* the reader has left */ } };
      try {
        await answer({ ...rest, send, signal: gone.signal });
      } catch (e) {
        // The kind of problem only, never the question.
        if (!gone.signal.aborted) console.error(`${name}: ${e && e.status === 401 ? "API key refused" : e && e.status ? `API ${e.status}` : "other"}`);
        send({ end: "cut", sources: [] });
      }
      try { out.close(); } catch { /* already closed */ }
    },
    cancel() { gone.abort(); },
  });
}
