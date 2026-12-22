// Paydial — © 2026 Uttam Muthukrishnan. All rights reserved.
// Supabase Edge Function "ask". Setup: docs/ASSISTANT.md. Needs the secret ANTHROPIC_API_KEY.
// It checks the login itself (config.toml turns the gateway's own check off, which doesn't know the newer keys),
// counts the question against the limits in the database, and only then asks Claude. Questions are never stored or logged here.
import Anthropic from "npm:@anthropic-ai/sdk@1.24.0";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { answer, BadRequest, digest, readInput, systemPrompt } from "./core.mjs";

const ORIGINS = ["https://uttam-muthukrishnan.github.io", "https://localhost", "capacitor://localhost"];
const RULES = "https://uttam-muthukrishnan.github.io/paydial/api/v1/";
const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") ?? "", maxRetries: 1 });

// The same files the app uses, so a new year or a corrected rule reaches the assistant without a new deployment.
let known: { at: number; rates: unknown[]; topics: string[] } = { at: 0, rates: [], topics: [] };
async function knowledge(year: number) {
  if (Date.now() - known.at < 3600_000) return known;
  const get = async (p: string) => { const r = await fetch(RULES + p, { signal: AbortSignal.timeout(4000) }); if (!r.ok) throw new Error(p); return r.json(); };
  try {
    const [book, index] = await Promise.all([get("rules/de.json"), get("index.json")]);
    const years = index.countries.DE.years;
    const files = await Promise.all([year, year + 1].filter((y) => years[y]).map((y) => get(years[y])));
    known = { at: Date.now(), ...digest(files, book) };
  } catch { /* keep the last copy; the assistant still searches the official pages */ }
  return known;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = {
    "access-control-allow-origin": ORIGINS.includes(origin) ? origin : ORIGINS[0], "vary": "Origin",
    "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "POST",
  };
  const refuse = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { ...cors, "content-type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST" || (origin && !ORIGINS.includes(origin))) return refuse(403, "not_allowed");
  if (Number(req.headers.get("content-length") ?? 0) > 60_000) return refuse(413, "too_long");
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, ""), apikey = req.headers.get("apikey") ?? "";
  if (!token || !apikey) return refuse(401, "sign_in");

  let input;
  try { input = readInput(await req.json()); } catch (e) { return refuse(400, e instanceof BadRequest ? "bad_question" : "bad_request"); }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return refuse(401, "sign_in");
  const { data: allowed, error: limitError } = await db.rpc("assistant_take");
  if (limitError) return refuse(503, "unavailable"); // no counting, no answers: the bill must stay capped
  if (allowed !== "ok") return refuse(429, String(allowed));

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const { rates, topics } = await knowledge(Number(today.slice(0, 4)));
  const system = systemPrompt({ lang: input.lang, today, rates, topics });
  const gone = new AbortController(), enc = new TextEncoder();
  const body = new ReadableStream({
    async start(out) {
      const send = (m: unknown) => { try { out.enqueue(enc.encode(JSON.stringify(m) + "\n")); } catch { /* the reader has left */ } };
      try {
        await answer({ client, input, system, send, signal: gone.signal });
      } catch (e) {
        // The kind of problem only, never the question.
        const kind = e instanceof Anthropic.RateLimitError ? "rate limit" : e instanceof Anthropic.AuthenticationError ? "API key refused" : e instanceof Anthropic.APIError ? `API ${e.status}` : "other";
        if (!gone.signal.aborted) console.error(`ask: ${kind}`);
        send({ end: "cut", sources: [] });
      }
      try { out.close(); } catch { /* already closed */ }
    },
    cancel() { gone.abort(); },
  });
  return new Response(body, { headers: { ...cors, "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});
