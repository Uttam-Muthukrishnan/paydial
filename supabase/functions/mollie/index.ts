// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Supabase Edge Function "mollie". Setup: docs/INVOICES.md.
// Each person connects their own Mollie account. Money goes from the client to that account; Verdiento never holds or moves it.
// Nothing about clients or invoices is written to the logs.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { sites, smallJson } from "../ask/shared.mjs";
import { serverKey } from "../site-chat/core.mjs";
import { authorizeUrl, BadRequest, call, invoiceBody, MollieError, pickProfile, readId, readInvoice, seal, tokens, unseal, view } from "./core.mjs";

const env = (k: string) => Deno.env.get(k) ?? "";
const ORIGINS = [...sites(env("SITE_ORIGINS")), "https://localhost", "capacitor://localhost"];
const app = { clientId: env("MOLLIE_CLIENT_ID"), secret: env("MOLLIE_CLIENT_SECRET"), redirect: env("MOLLIE_REDIRECT") };
const KEY = env("TOKEN_KEY"), TEST = env("MOLLIE_LIVE") !== "yes"; // test mode unless switched on by hand
const admin = createClient(env("SUPABASE_URL"), serverKey(env("SUPABASE_SECRET_KEYS"), env("SUPABASE_SERVICE_ROLE_KEY")), { auth: { persistSession: false, autoRefreshToken: false } });
const must = <T>(r: { data: T; error: unknown }) => { if (r.error) throw new Error("database"); return r.data; };

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = { "access-control-allow-origin": ORIGINS.includes(origin) ? origin : ORIGINS[0], "vary": "Origin", "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "POST" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST" || (origin && !ORIGINS.includes(origin))) return reply({ error: "not_allowed" }, 403);
  if (Number(req.headers.get("content-length") ?? 0) > 60_000) return reply({ error: "too_long" }, 413);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, ""), apikey = req.headers.get("apikey") ?? "";
  if (!token || !apikey) return reply({ error: "sign_in" }, 401);
  if (!app.clientId || !app.secret || !app.redirect || !KEY) return reply({ error: "unavailable" }, 503);

  try {
    const own = createClient(env("SUPABASE_URL"), apikey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: who, error } = await own.auth.getUser(token);
    if (error || !who.user) return reply({ error: "sign_in" }, 401);
    const me = who.user.id;
    if (must(await own.rpc("passed_required_mfa")) !== true) return reply({ error: "sign_in" }, 401);
    const q = await smallJson(req).catch(() => ({}));

    const linked = async () => must(await admin.from("mollie_links").select("token, profile_id").eq("user_id", me).maybeSingle());
    const access = async () => {
      const l = await linked();
      if (!l) throw new BadRequest("not_linked");
      const old = await unseal(l.token, KEY, me), t = await tokens(fetch, app, { refresh: old });
      if (t.refresh !== old) must(await admin.from("mollie_links").update({ token: await seal(t.refresh, KEY, me) }).eq("user_id", me));
      return { token: t.access, profileId: l.profile_id };
    };
    const list = async () => (must(await admin.from("mollie_invoices").select("body").eq("user_id", me).not("mollie_id", "is", null).order("created_at", { ascending: false }).limit(200)) ?? []).map((r) => r.body);

    if (q.do === "connect") {
      const state = "pdl-" + [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
      must(await admin.from("mollie_states").delete().lt("created_at", new Date(Date.now() - 600_000).toISOString()));
      must(await admin.from("mollie_states").insert({ state, user_id: me }));
      return reply({ url: authorizeUrl({ ...app, state, lang: q.lang }) });
    }
    if (q.do === "finish") {
      // Only the person who started can finish, and only once: nobody can slip their own Mollie account into someone else's app.
      const hit = must(await admin.from("mollie_states").delete().eq("state", String(q.state)).eq("user_id", me).gt("created_at", new Date(Date.now() - 600_000).toISOString()).select("state"));
      if (!hit || !hit.length || typeof q.code !== "string") throw new BadRequest("state");
      const t = await tokens(fetch, app, { code: q.code });
      const profile_id = pickProfile(await call(fetch, "profiles", { token: t.access }));
      must(await admin.from("mollie_links").upsert({ user_id: me, token: await seal(t.refresh, KEY, me), profile_id }));
      return reply({ linked: true, test: TEST, list: await list() });
    }
    if (q.do === "status") {
      if (!(await linked())) return reply({ linked: false, list: await list() });
      const open = must(await admin.from("mollie_invoices").select("id, mollie_id, body").eq("user_id", me).not("mollie_id", "is", null).in("body->>status", ["open", "overdue"]).limit(25)) ?? [];
      if (open.length) {
        const a = await access();
        await Promise.all(open.map(async (r) => {
          const m = await call(fetch, `sales-invoices/${encodeURIComponent(r.mollie_id)}${TEST ? "?testmode=true" : ""}`, { token: a.token }).catch(() => null);
          if (m) must(await admin.from("mollie_invoices").update({ body: view(m, { ...r.body, id: r.id }) }).eq("id", r.id).eq("user_id", me));
        }));
      }
      return reply({ linked: true, test: TEST, list: await list() });
    }
    if (q.do === "send") {
      const v = readInvoice(q.invoice);
      const { count, error: e } = await admin.from("mollie_invoices").select("id", { count: "exact", head: true }).eq("user_id", me).gt("created_at", new Date(Date.now() - 86_400_000).toISOString());
      if (e) throw new Error("database");
      if ((count ?? 0) >= 30) return reply({ error: "limit" }, 429);
      // The row comes first and its id is Mollie's idempotency key, so pressing twice or losing the connection can't send two invoices.
      const { error: taken } = await admin.from("mollie_invoices").insert({ id: v.id, user_id: me, body: {} });
      if (taken) {
        const before = must(await admin.from("mollie_invoices").select("mollie_id, body").eq("id", v.id).eq("user_id", me).maybeSingle());
        if (!before) throw new BadRequest("id");
        if (before.mollie_id) return reply({ invoice: before.body });
      }
      const a = await access();
      let m;
      try { m = await call(fetch, "sales-invoices", { method: "POST", token: a.token, key: v.id, body: invoiceBody(v, { profileId: a.profileId, test: TEST }) }); } catch (x) {
        // Refused for certain: nothing was sent, so the row can go. After a timeout it stays, and trying again uses the same key.
        if (x instanceof MollieError && x.status >= 400 && x.status < 500) await admin.from("mollie_invoices").delete().eq("id", v.id).eq("user_id", me);
        throw x;
      }
      const invoice = view(m, v);
      must(await admin.from("mollie_invoices").update({ mollie_id: m.id, body: invoice }).eq("id", v.id).eq("user_id", me));
      return reply({ invoice });
    }
    if (q.do === "cancel") {
      const r = must(await admin.from("mollie_invoices").select("id, mollie_id, body").eq("id", readId(q.id)).eq("user_id", me).maybeSingle());
      if (!r || !r.mollie_id) throw new BadRequest("id");
      const a = await access();
      const m = await call(fetch, `sales-invoices/${encodeURIComponent(r.mollie_id)}`, { method: "PATCH", token: a.token, body: { ...(TEST ? { testmode: true } : {}), status: "cancelled" } });
      const invoice = view(m, { ...r.body, id: r.id });
      must(await admin.from("mollie_invoices").update({ body: invoice }).eq("id", r.id).eq("user_id", me));
      return reply({ invoice });
    }
    if (q.do === "disconnect") {
      must(await admin.from("mollie_links").delete().eq("user_id", me)); // the person can also remove Verdiento in their Mollie account
      return reply({ linked: false });
    }
    throw new BadRequest("do");
  } catch (e) {
    if (e instanceof BadRequest) return reply({ error: "bad", field: e.message }, 400);
    if (e instanceof MollieError) { console.error(`mollie: ${e.status}${e.field ? " " + e.field : ""}`); return reply({ error: e.status === 401 || e.status === 400 && !e.field ? "reconnect" : "mollie", field: e.field }, 502); }
    console.error("mollie: other");
    return reply({ error: "unavailable" }, 503);
  }
});
