// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// The assistant's server logic with a fake Claude: no key, no network, no cost. Run with: node tests/ask.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answer, BadRequest, digest, isOfficial, readInput, systemPrompt } from "../supabase/functions/ask/core.mjs";
let n = 0; const check = async (name, f) => { await f(); n++; };
const q = (content) => ({ role: "user", content });
const text = (t, ...urls) => ({ type: "text", text: t, citations: urls.map((url) => ({ type: "web_search_result_location", url, title: "Seite" })) });
function fake(...replies) {
  const calls = [];
  return { calls, beta: { messages: { stream: (params) => {
    calls.push(structuredClone(params)); const r = replies.shift();
    return { async *[Symbol.asyncIterator]() { for (const b of r.content) { yield { type: "content_block_start", content_block: b }; if (b.type === "text") yield { type: "content_block_delta", delta: { type: "text_delta", text: b.text } }; } }, finalMessage: async () => r };
  } } } };
}
const run = async (client, messages = [q("Wie hoch ist der Mindestlohn?")]) => { const out = []; await answer({ client, input: { messages, lang: "de" }, system: "s", send: (m) => out.push(m) }); return out; };

await check("input: only short alternating texts ending in a question", () => {
  assert.deepEqual(readInput({ lang: "de", messages: [q(" a ")] }), { lang: "de", messages: [q("a")], help: false });
  assert.equal(readInput({ messages: [q("x".repeat(9000))] }).messages[0].content.length, 1500);
  for (const messages of [undefined, [], [q("")], [q("a"), q("b")], [q("a"), { role: "assistant", content: "b" }], [{ role: "system", content: "x" }], [{ role: "user", content: [{ type: "text" }] }], Array(11).fill(q("a"))])
    assert.throws(() => readInput({ messages }), BadRequest);
});
await check("official sites only, no look-alikes", () => {
  assert.ok(isOfficial("https://www.bmas.de/x")); assert.ok(isOfficial("https://zoll.de/"));
  for (const u of ["https://bmas.de.evil.example/", "https://evilbmas.de/", "http://www.bmas.de/", "javascript:alert(1)", "x"]) assert.ok(!isOfficial(u), u);
});
await check("a sourced answer", async () => {
  const c = fake({ stop_reason: "end_turn", content: [{ type: "server_tool_use" }, text("14,60 €", "https://www.bmas.de/a", "https://www.bmas.de/a", "https://blog.example/b")] });
  assert.deepEqual(await run(c), [{ search: 1 }, { t: "14,60 €" }, { end: "ok", sources: [{ url: "https://www.bmas.de/a", name: "Seite" }] }]);
  const p = c.calls[0];
  assert.equal(p.tools[0].allowed_domains.length, 13); assert.equal(p.output_config.effort, "medium"); assert.equal(p.fallbacks, "default");
  for (const k of ["temperature", "tool_choice", "thinking"]) assert.ok(!(k in p), k);
});
await check("no official source: no sources claimed", async () => assert.deepEqual((await run(fake({ stop_reason: "end_turn", content: [text("Hm", "https://blog.example/")] }))).at(-1), { end: "ok", sources: [] }));
await check("a paused turn goes on with the content unchanged", async () => {
  const first = [{ type: "server_tool_use", id: "1" }], c = fake({ stop_reason: "pause_turn", content: first }, { stop_reason: "end_turn", content: [text("ok")] });
  assert.equal((await run(c)).at(-1).end, "ok"); assert.deepEqual(c.calls[1].messages[1], { role: "assistant", content: first });
});
await check("it never goes on for ever, and says when it was refused or cut", async () => {
  const c = fake(...Array(9).fill({ stop_reason: "pause_turn", content: [] })); assert.equal((await run(c)).at(-1).end, "cut"); assert.equal(c.calls.length, 5);
  assert.equal((await run(fake({ stop_reason: "refusal", content: [] }))).at(-1).end, "refused");
  assert.equal((await run(fake({ stop_reason: "max_tokens", content: [text("a")] }))).at(-1).end, "cut");
});
await check("the prompt carries the current rules and marks what isn't decided", () => {
  const read = (f) => JSON.parse(readFileSync(new URL("../api/v1/" + f, import.meta.url), "utf8"));
  const d = digest([read("de/2026.json"), read("de/2027.json")], read("rules/de.json"));
  const s = systemPrompt({ lang: "de", today: "2026-12-22", ...d });
  assert.match(s, /"minimumWage":14\.6/); assert.match(s, /not decided yet/); assert.ok(!/\{next:/.test(s)); assert.ok(s.length < 16000, String(s.length));
});
console.log(`${n} assistant checks passed.`);
