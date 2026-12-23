// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Supabase Edge Function "ask". Setup: docs/ASSISTANT.md. Needs the secret ANTHROPIC_API_KEY.
// It checks the login itself (config.toml turns the gateway's own check off, which doesn't know the newer keys),
// counts the question against the limits in the database, and only then asks Claude. Questions are never stored or logged here.
import Anthropic from "npm:@anthropic-ai/sdk@1.24.0";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { BadRequest, readInput, systemPrompt } from "./core.mjs";
import { answerStream, berlinDay, knowledge, sites, smallJson } from "./shared.mjs";

const MOVED = Deno.env.get("SITE_ORIGINS"); // the website's own address, once it has one
const ORIGINS = [...sites(MOVED), "https://localhost", "capacitor://localhost"];
const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") ?? "", maxRetries: 1 });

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
  try { input = readInput(await smallJson(req)); } catch (e) { return e instanceof RangeError ? refuse(413, "too_long") : refuse(400, e instanceof BadRequest ? "bad_question" : "bad_request"); }
  if (input.help) return refuse(422, "help"); // the page names people to talk to; this never goes to the AI

  const db = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return refuse(401, "sign_in");
  const { data: allowed, error: limitError } = await db.rpc("assistant_take");
  if (limitError) return refuse(503, "unavailable"); // no counting, no answers: the bill must stay capped
  if (allowed !== "ok") return refuse(429, String(allowed));

  const today = berlinDay(), { rates, topics } = await knowledge(Number(today.slice(0, 4)), MOVED);
  const body = answerStream({ name: "ask", client, input, system: systemPrompt({ lang: input.lang, today, rates, topics }) });
  return new Response(body, { headers: { ...cors, "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});
