// Paydial — © 2026 Uttam Muthukrishnan. All rights reserved.
// Does the assistant pick the right checked answer, and none at all when it has none? Run with: node tests/match.test.mjs
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const book = JSON.parse(read("api/v1/rules/de.json"));
const scope = {}; new Function("window", read("api/v1/answers.js"))(scope);
const answers = scope.PaydialAnswers("en-GB"), find = (q) => answers.find(q, book.topics);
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
// The chat on the website looks through its own answers and the checked ones together.
new Function("window", read("wannetto/about/chat-answers.js"))(scope);
const all = [...scope.WannettoAnswers, ...book.topics], site = {
  what: ["What does the app do?", "Was macht die App?"], free: ["how much does it cost", "Was kostet die App?", "is it free", "kostenlos?"], start: ["how do I start", "I want to try the demo", "Wie kann ich die App testen?", "sign up"],
  data: ["is my data safe", "Datenschutz", "who can see my shifts", "privacy", "Sind meine Daten sicher?"], exact: ["how accurate is it", "Wie genau ist die Berechnung?"], invoices: ["can I write invoices", "Rechnung schreiben", "mollie", "freelancer invoice"],
  business: ["how do you make money", "Geschäftsmodell", "business model", "bank licence"], market: ["how big is the market", "Wie groß ist der Markt?"], status: ["is there an iphone app", "App Store", "android app"], offline: ["does it work offline", "ohne Internet"],
  contact: ["contact", "who built this", "Kontakt", "email address"], name: ["what does the name mean", "Was bedeutet der Name?"], jobs: ["several jobs", "mehrere Jobs", "can I track two jobs"], rules: ["what happens when the law changes", "Wo kommen die Zahlen her?"], language: ["which languages", "auf Deutsch?"], adviser: ["do I still need a tax adviser", "Steuerberater"], payday: ["when will I be paid", "Wann ist Zahltag?"],
};
const chat = [];
for (const id in site) site[id].forEach((q) => chat.push([q, id]));
scope.WannettoAnswers.forEach((t) => chat.push([t.en.q, t.id], [t.de.q, t.id]));
book.topics.forEach((t) => chat.push([t.en.q, t.id], [t.de.q, t.id]));
["who won the football match yesterday", "best pizza in Berlin", "Wie wird das Wetter morgen?", "Bundestagswahl"].forEach((q) => chat.push([q, null]));
chat.forEach(([q, want]) => { const got = (answers.find(q, all) || {}).id || null; if (got !== want) { console.error(`FAIL  website chat "${q}": wanted ${want}, got ${got}`); process.exitCode = 1; } });
console.log(`${chat.length} questions tried on the website chat.`);
const bad = cases.map(([q, id]) => [q, id, (find(q) || {}).id || null]).filter(([, a, b]) => a !== b);
bad.forEach(([q, want, got]) => console.error(`FAIL  "${q}": wanted ${want}, got ${got}`));
console.log(`${cases.length - bad.length} of ${cases.length} questions matched as they should.`);
if (bad.length) process.exitCode = 1;
