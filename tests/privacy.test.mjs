// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// The filter that keeps personal details away from the AI, in the browser and on the server. Run with: node tests/privacy.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PERSONAL, readInput, systemPrompt } from "../supabase/functions/ask/core.mjs";
import { sitePrompt } from "../supabase/functions/site-chat/core.mjs";
import { FILTER } from "../scripts/build-facts.mjs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n"), { clean, care, list } = globalThis.VerdientoPrivacy;

const out = { // the text, and what must not be left of it
  "Meine IBAN ist DE89 3704 0044 0532 0130 00, reicht das?": "3704", "iban de89370400440532013000": "3704", "Mail an max.muster@example.org bitte": "example", "Rufen Sie mich an: 0151 23456789": "23456789", "call me on +49 (0)30 1234-567": "1234",
  "Tel. 030/1234567": "1234567", "Steuer-ID 12 345 678 901 falsch?": "678", "Meine Steuernummer 12/345/67890": "67890", "SV-Nummer 65 170839 J 008": "170839", "Karte 4111 1111 1111 1111": "1111", "geboren am 03.04.1999, bin ich zu alt": "1999",
  "born on 3/4/1999": "1999", "Ich wohne in der Musterstraße 12a, 10115 Berlin": "10115", "Hauptstr. 5, zahlt der Chef": "Hauptstr", "Am Alten Weg 7 arbeite ich": "Weg 7", "I live at 12 Baker Street": "Baker", "Ich heiße Max Mustermann und habe zwei Jobs": "Muster", "My name is Alex Miller, what now": "Miller", "mein Name ist Özlem": "Özlem",
};
for (const [q, gone] of Object.entries(out)) for (const lang of ["de", "en"]) { const c = clean(q, lang); assert.ok(!c.text.includes(gone) && c.found.length, `${q} → ${c.text}`); assert.equal(clean(c.text, lang).found.length, 0, "cleaning twice changes nothing: " + c.text); }
assert.equal(clean("Ich heiße Max und verdiene 14 € pro Stunde", "de").text, "Ich heiße [Name] und verdiene 14 € pro Stunde"); // the question itself stays
const keep = ["Wie viel bleibt von 1.200 € brutto?", "What changes in 2027?", "Darf ich 20 Stunden pro Woche arbeiten?", "Ist mein Arbeitsweg 30 km absetzbar?", "Studienplatz 2027 und Minijob", "Was gilt nach § 4 Nr. 11 EStG?", "Pause von 09:00 bis 15:30", "Minijob-Grenze 603 €, 2027 dann 633 €", "Rechnung RE-2026-001",
  "I earn €1,250.50 a month", "Vom 01.12.2026 bis 31.12.2026 krank", "Der Weg 15 Minuten zur Arbeit", "Steuerklasse 1 oder 6?", "36 Monate mit 1.500 €", "Wie heiße ich in der App?", "Am Arbeitsplatz 30 Grad, muss ich bleiben?", "Can I work 120 full days or 240 half days?"];
for (const q of [...keep, ...JSON.parse(read("api/v1/rules/de.json")).topics.flatMap((t) => [t.de.q, t.en.q])]) for (const lang of ["de", "en"]) { const c = clean(q, lang); assert.equal(c.text, q); assert.deepEqual(c.found, []); }

for (const q of ["Ich will nicht mehr leben", "I want to kill myself", "Ich will mir das Leben nehmen", "Selbstmord", "I don't want to live anymore", "i want to die"]) { assert.match(care(q, "de"), /0800 111 0 111.*112/s); assert.match(care(q, "en"), /112/); assert.equal(readInput({ messages: [{ role: "user", content: q }] }).help, true, q); }
for (const q of [...keep, "Wie kann ich davon leben?", "Lohnt sich das Leben in Berlin?", "deadline", "Was passiert, wenn mein Chef stirbt?"]) assert.equal(care(q, "de"), "", q);

assert.equal(list(["eine E-Mail-Adresse", "einen Namen", "eine Adresse"], "de"), "eine E-Mail-Adresse, einen Namen und eine Adresse");
const inp = readInput({ lang: "de", messages: [{ role: "user", content: "Ich heiße Max" }, { role: "assistant", content: "Hallo max@example.org" }, { role: "user", content: "Tel. 030/1234567" }] });
assert.ok(!/Max|example|1234567/.test(JSON.stringify(inp)), "the server cleans every message again"); assert.equal(inp.help, false);
assert.equal(read(FILTER[0]), read(FILTER[1]), "run: node scripts/build-facts.mjs");
for (const s of [systemPrompt({ lang: "de", today: "2026-12-22" }), sitePrompt({ lang: "en", today: "2026-12-22", page: "", answers: "" })]) assert.ok(s.includes(PERSONAL) && /Never ask for personal details/.test(s) && /Never claim to be a person/.test(s));
for (const f of ["ask", "site-chat"]) assert.match(read(`supabase/functions/${f}/index.ts`), /if \(input\.help\) return refuse\(422/);
console.log(`${Object.keys(out).length} personal details taken out, ${keep.length} ordinary questions left alone, distress never reaches the AI.`);
