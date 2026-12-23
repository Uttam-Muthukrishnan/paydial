// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Supabase Edge Function "site-chat": AI answers for visitors of the project website. Setup: docs/WEBSITE-CHAT.md.
// Visitors have no account, so anyone can call this. What keeps the bill small is the count in the database
// (per visitor, per day and per month): without it there is no answer. Questions are never stored or logged here.
import Anthropic from "npm:@anthropic-ai/sdk@1.24.0";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { BadRequest, readInput } from "../ask/core.mjs";
import { answerStream, berlinDay, knowledge, sites, smallJson } from "../ask/shared.mjs";
import { serverKey, sitePrompt, visitorCode } from "./core.mjs";
import { ANSWERS, PAGE } from "./facts.mjs";

const env = (k: string) => Deno.env.get(k) ?? "";
const ORIGINS = sites(env("SITE_ORIGINS"));
const SECRET = serverKey(env("SUPABASE_SECRET_KEYS"), env("SUPABASE_SERVICE_ROLE_KEY"));
const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), maxRetries: 1 });
const admin = createClient(env("SUPABASE_URL"), SECRET, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = { "access-control-allow-origin": ORIGINS.includes(origin) ? origin : ORIGINS[0], "vary": "Origin", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST" };
  const refuse = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST" || !ORIGINS.includes(origin)) return refuse(403, "not_allowed");
  if (Number(req.headers.get("content-length") ?? 0) > 60_000) return refuse(413, "too_long");
  if (!env("ANTHROPIC_API_KEY") || !SECRET) return refuse(503, "unavailable");

  let input;
  try { input = readInput(await smallJson(req)); } catch (e) { return e instanceof RangeError ? refuse(413, "too_long") : refuse(400, e instanceof BadRequest ? "bad_question" : "bad_request"); }
  if (input.help) return refuse(422, "help"); // the page names people to talk to; this never goes to the AI

  // The address is only turned into today's code. Someone who fakes it still meets the limits for everyone together.
  const day = berlinDay(), code = await visitorCode(req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "", day, SECRET);
  const { data: allowed, error } = await admin.rpc("site_chat_take", { p_visitor: code });
  if (error) { console.error("site-chat: the count isn't set up or can't be reached"); return refuse(503, "unavailable"); }
  if (allowed !== "ok") return refuse(429, String(allowed));

  const { rates, topics } = await knowledge(Number(day.slice(0, 4)), env("SITE_ORIGINS"));
  const system = sitePrompt({ lang: input.lang, today: day, rates, topics, page: PAGE, answers: ANSWERS });
  return new Response(answerStream({ name: "site-chat", client, input, system, searches: 2, resumes: 2 }), { headers: { ...cors, "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});
