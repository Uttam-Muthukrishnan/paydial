// Paydial — © 2026 Uttam Muthukrishnan. All rights reserved.
// Does the assistant pick the right checked answer, and none at all when it has none? Run with: node tests/match.test.mjs
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const src = read("assistant.js"), book = JSON.parse(read("api/v1/rules/de.json"));
const find = new Function("book", src.slice(src.indexOf("  const norm = "), src.indexOf("  /* ---------- your own numbers")) + "return find;")(book);
const cases = book.topics.flatMap((t) => [[t.en.q, t.id], [t.de.q, t.id]]);
const same = {
  "minijob-limit": ["minijob limit", "How much can I earn in a minijob?", "Wie viel darf ich im Minijob verdienen?", "Minijob Grenze 2027", "what is the maximum for a mini job"], "minijob-over": ["I earned too much, over the minijob limit", "Minijob Grenze überschritten"],
  "minimum-wage": ["mindestlohn", "minimum wage 2027", "Wie viel ist der Mindestlohn 2027?"], midijob: ["midijob", "Was bedeutet Midijob?"],
  "student-20h": ["werkstudent 20 stunden", "working student hours", "Wie viele Stunden als Werkstudent?"], "student-visa": ["student visa 140 days", "international student residence permit work"],
  breaks: ["pause 6 stunden", "how long is my break?", "lunch break"], "max-hours": ["maximum hours per day", "tägliche Höchstarbeitszeit"], rest: ["ruhezeit", "rest between shifts"],
  holiday: ["how many vacation days", "Urlaub im Minijob", "Urlaubsanspruch"], sick: ["I am sick", "krank im Minijob", "Krankmeldung"], "public-holiday": ["public holiday pay", "Feiertag Lohn", "Weihnachten bezahlt"],
  notice: ["Kündigungsfrist", "how do I quit my job", "notice period in Probezeit"], payslip: ["no payslip", "Lohnabrechnung fehlt"], "pension-opt-out": ["Rentenversicherung befreien", "opt out of pension"],
  "second-job": ["Zweitjob Steuer", "second job tax"], "tax-class": ["Steuerklasse", "tax class if married"], "tax-return": ["Steuererklärung", "tax refund"], "reform-2027": ["Steuerreform", "what changes in 2027"], deductions: ["Sozialabgaben", "why are the deductions so high"],
};
for (const id in same) same[id].forEach((q) => cases.push([q, id]));
["who won the football match yesterday", "zebra two", "zebra four", "zebra six hours", "weather tomorrow", "Wie wird das Wetter morgen?", "best pizza in Berlin", "one two three", "job", "my employer is rude", "how do I open a bank account", "Bundestagswahl", "help", "how do I change my address", "rent increase", "Kindergeld Höhe", "BAföG Rückzahlung", "driving licence", "how much is a used car", "Elterngeld beantragen", "write me a poem", "sick car engine", "???", "10", "do I pay tax on bitcoin"].forEach((q) => cases.push([q, null]));
const bad = cases.map(([q, id]) => [q, id, (find(q) || {}).id || null]).filter(([, a, b]) => a !== b);
bad.forEach(([q, want, got]) => console.error(`FAIL  "${q}": wanted ${want}, got ${got}`));
console.log(`${cases.length - bad.length} of ${cases.length} questions matched as they should.`);
process.exit(bad.length ? 1 : 0);
