// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// The website chat's server side with a fake Claude: no key, no network, no cost. Run with: node tests/site-chat.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { digest } from "../supabase/functions/ask/core.mjs";
import { answerStream, berlinDay, smallJson } from "../supabase/functions/ask/shared.mjs";
import { network, serverKey, sitePrompt, visitorCode } from "../supabase/functions/site-chat/core.mjs";
import { ANSWERS, PAGE } from "../supabase/functions/site-chat/facts.mjs";
import { build } from "../scripts/build-facts.mjs";
let n = 0; const check = async (name, f) => { await f(); n++; };
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n");

await check("the AI knows the page as it is now", () => assert.equal(read("supabase/functions/site-chat/facts.mjs"), build(), "run: node scripts/build-facts.mjs"));
await check("the prompt has the facts and rules, and no email address", () => {
  const j = (f) => JSON.parse(read("api/v1/" + f)), d = digest([j("de/2026.json"), j("de/2027.json")], j("rules/de.json"));
  const s = sitePrompt({ lang: "de", today: "2026-12-22", page: PAGE, answers: ANSWERS, ...d });
  assert.match(s, /4\.70 million/); assert.match(s, /Banks: still needed/); assert.match(s, /"minimumWage":14\.6/); assert.match(s, /isn't published/);
  assert.ok(!s.includes("@")); assert.ok(!/undefined|\[object/.test(s)); assert.ok(s.length < 28000, String(s.length));
});
await check("one visitor, one code; another day, another code; the address isn't in it", async () => {
  const a = await visitorCode("203.0.113.7", "2026-12-22", "k");
  assert.match(a, /^[0-9a-f]{64}$/); assert.equal(a, await visitorCode("203.0.113.7, 10.0.0.1", "2026-12-22", "k"));
  for (const other of [["203.0.113.8", "2026-12-22", "k"], ["203.0.113.7", "2026-12-23", "k"], ["203.0.113.7", "2026-12-22", "z"]]) assert.notEqual(a, await visitorCode(...other));
});
await check("IPv6 is counted by network", () => {
  assert.equal(network("2001:DB8:1:2:aaaa::1"), network("2001:db8:0001:2:bbbb:1:2:3")); assert.notEqual(network("2001:db8:1:2::1"), network("2001:db8:1:3::1"));
  assert.equal(network("2001:db8::1"), "2001:db8:0:0"); assert.equal(network(""), "");
});
await check("the server key, in both ways projects keep it", () => {
  assert.equal(serverKey('{"default":"new"}', "old"), "new"); assert.equal(serverKey("", "old"), "old"); assert.equal(serverKey("{}", ""), "");
});
await check("a request that is too long is dropped, whatever length it claims", async () => {
  const req = (body, headers = {}) => new Request("https://example.de", { method: "POST", body, headers, duplex: "half" });
  assert.deepEqual(await smallJson(req('{"a":"ä"}')), { a: "ä" }); await assert.rejects(smallJson(req("{")), SyntaxError);
  let sent = 0; const endless = new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(20_000)); } }); // no length at all
  await assert.rejects(smallJson(req(endless)), RangeError); assert.ok(sent < 8, `stopped reading after ${sent} pieces`);
});
await check("the answer streams, with the smaller search limit", async () => {
  const calls = [], content = [{ type: "text", text: "Ja.", citations: [] }];
  const client = { beta: { messages: { stream: (p) => { calls.push(p); return { async *[Symbol.asyncIterator]() { yield { type: "content_block_delta", delta: { type: "text_delta", text: "Ja." } }; }, finalMessage: async () => ({ stop_reason: "end_turn", content }) }; } } } };
  const out = await new Response(answerStream({ name: "t", client, input: { messages: [{ role: "user", content: "?" }] }, system: "s", searches: 2, resumes: 2 })).text();
  assert.deepEqual(out.trim().split("\n").map((l) => JSON.parse(l)), [{ t: "Ja." }, { end: "ok", sources: [] }]); assert.equal(calls[0].tools[0].max_uses, 2);
});
await check("a failure is reported by kind only, never with the question", async () => {
  const seen = [], real = console.error; console.error = (...a) => seen.push(a.join(" "));
  const client = { beta: { messages: { stream: () => { throw Object.assign(new Error("secret question"), { status: 529 }); } } } };
  const out = await new Response(answerStream({ name: "t", client, input: { messages: [] }, system: "s" })).text(); console.error = real;
  assert.deepEqual(JSON.parse(out), { end: "cut", sources: [] }); assert.deepEqual(seen, ["t: API 529"]);
});
await check("the database: only the server may count, and the caps are there", () => {
  const s = read("docs/sql/2026-12-site-chat.sql");
  assert.match(s, /enable row level security/); assert.match(s, /revoke all on function public\.site_chat_take\(text\) from public, anon, authenticated/); assert.match(s, /to service_role/); assert.match(s, /per_month\s+constant integer := 500/);
  assert.match(berlinDay(new Date("2026-12-22T23:30:00Z")), /^2026-12-23$/);
});
console.log(`${n} website chat server checks passed.`);
