// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Checks the sums behind the money pages and the QR code. Run with: node tests/calc.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
await import("../calc.js"); await import("../qr.js");
const C = globalThis.PaydialCalc, Q = globalThis.PaydialQr, G = createRequire(import.meta.url)("../api/v1/de-payroll.js"), rates = JSON.parse(readFileSync(new URL("../api/v1/de/2026.json", import.meta.url), "utf8"));
let n = 0; const test = (name, fn) => { try { fn(); n++; console.log("ok   " + name); } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n     ${e.message.split("\n").slice(0, 22).join("\n     ")}`); } };

test("messages from banks and Apple Pay are understood", () => {
  const read = (title, body) => { const r = C.readNotice({ title, body }); return r && [r.cents, r.name, r.refund, r.currency]; };
  assert.deepEqual(read("Kartenzahlung", "Sie haben 12,50 € bei REWE Markt bezahlt. Kontostand: 340,20 €"), [-1250, "REWE Markt", false, "EUR"]);
  assert.deepEqual(read("Zalando", "-39,90 EUR"), [-3990, "Zalando", false, "EUR"]);
  assert.deepEqual(read("Card payment", "You spent €1,204.99 at Media Markt with card ending 1234"), [-120499, "Media Markt", false, "EUR"]);
  assert.deepEqual(read("Erstattung", "39,90 € von Zalando erhalten"), [3990, "Zalando", true, "EUR"]);
  assert.deepEqual(read("Refund", "You received a refund of €39.90 from Zalando"), [3990, "Zalando", true, "EUR"]);
  assert.deepEqual(read("Geldeingang", "Gutschrift über 1.250,00 € von Café Linden GmbH"), [125000, "Café Linden GmbH", false, "EUR"]);
  assert.deepEqual(read("Überweisung", "Ihre Überweisung über 25,00 € an Lena Vogt wurde ausgeführt."), [-2500, "Lena Vogt", false, "EUR"]);
  assert.deepEqual(read("Payment", "£8.20 at Pret"), [-820, "Pret", false, "GBP"]);
});
test("messages that aren't about money moving are left alone", () => {
  for (const [t, b] of [["Zahlung abgelehnt", "12,50 € bei REWE wurde abgelehnt"], ["Card declined", "€12.50 at Tesco was declined"], ["TAN", "Ihre TAN für 250,00 € an Max lautet 123456"], ["Freigabe nötig", "Bitte 49,00 € bei Amazon freigeben"], ["Unser Angebot", "Sichern Sie sich 50 € Bonus"], ["Hallo", "Ihr Kontoauszug ist da"], ["", ""]]) assert.equal(C.readNotice({ title: t, body: b }), null, t);
  assert.equal(C.readNotice(null), null);
});
test("Apple Pay: amount as text or number", () => {
  assert.equal(C.readTap({ amount: "12,50 €", merchant: " REWE  City " }).cents, -1250); assert.equal(C.readTap({ amount: "12,50 €", merchant: " REWE  City " }).name, "REWE City");
  assert.equal(C.readTap({ amount: "3.2", merchant: "" }).cents, -320); assert.equal(C.readTap({ amount: "€1,024.00" }).cents, -102400); assert.equal(C.readTap({ amount: "" }), null); assert.equal(C.readTap({ amount: "abc" }), null);
});
test("the same payment told twice is found once", () => {
  const now = Date.now(), items = [{ id: "a", src: "live", via: "wallet", cents: -1250, name: "REWE", made: now - 60000 }];
  assert.equal(C.twin(items, { cents: -1250, via: "notice", name: "REWE Markt 12" }, now).id, "a"); assert.equal(C.twin(items, { cents: -1250, via: "wallet", name: "REWE" }, now), null, "two taps are two payments");
  assert.equal(C.twin(items, { cents: -1250, via: "notice" }, now + 11 * 60000), null); assert.equal(C.twin(items, { cents: -1251, via: "notice" }, now), null);
});
test("a refund finds its purchase, once", () => {
  const items = [{ id: "a", date: "2026-11-02", cents: -3990, name: "ZALANDO SE", cat: "shop" }, { id: "b", date: "2026-11-20", cents: -8990, name: "Zalando Online", cat: "shop" }, { id: "c", date: "2026-11-20", cents: -3990, name: "REWE", cat: "food" }], back = { id: "r", date: "2026-12-01", cents: 3990, name: "Zalando" };
  assert.equal(C.refundOf(items, back).id, "a"); items.push({ ...back, of: "a" }); assert.equal(C.refundOf(items, { ...back, id: "r2" }).id, "b", "the first one is already refunded");
  assert.equal(C.refundOf(items, { ...back, id: "r3", cents: 99900 }), null); assert.equal(C.refundOf(items, { ...back, id: "r4", name: "Lena" }), null); assert.equal(C.refundOf(items, { ...back, id: "r5", date: "2027-12-01" }), null);
});
test("payments every three, six and twelve months", () => {
  const f = { day: 31, every: 3, from: "2026-11", cents: 5400 }; assert.equal(C.dueIn(f, "2026-11"), "2026-11-30"); assert.equal(C.dueIn(f, "2026-12"), null); assert.equal(C.dueIn(f, "2027-02"), "2027-02-28"); assert.equal(C.dueIn(f, "2026-08"), "2026-08-31");
  assert.equal(C.dueIn({ day: 5, ends: "2027-01-31" }, "2027-01"), "2027-01-05"); assert.equal(C.dueIn({ day: 5, ends: "2027-01-31" }, "2027-02"), null); assert.equal(C.perMonth(f), 1800);
});
test("until when a contract can be ended", () => {
  assert.deepEqual(C.ending({ kind: "consumer", end: "2027-03-31" }, "2026-12-23"), { by: "2027-02-28", ends: "2027-03-31" });
  assert.deepEqual(C.ending({ kind: "consumer", end: "2027-01-10" }, "2026-12-23"), { by: null, ends: "2027-01-23" }, "too late for the end, so a month from today");
  assert.deepEqual(C.ending({ kind: "consumer", end: "" }, "2026-12-31"), { by: null, ends: "2027-01-31" });
  assert.deepEqual(C.ending({ kind: "insurance", end: "2026-12-31" }, "2026-12-23"), { by: "2027-09-30", ends: "2027-12-31" });
  assert.deepEqual(C.ending({ kind: "rent" }, "2026-12-03"), { by: "2026-12-03", ends: "2027-02-28" }); assert.deepEqual(C.ending({ kind: "rent" }, "2026-12-23"), { by: "2027-01-05", ends: "2027-03-31" }, "1 January is a holiday, the 3rd a Sunday");
  assert.equal(C.ending({ kind: "rent" }, "2026-04-01").by, "2026-04-04", "Good Friday 2026 is on 3 April");
});
test("the forecast finds the lowest day", () => {
  const f = C.forecast({ start: 50000, from: "2026-12-23", days: 30, daily: 1000, events: [{ date: "2027-01-01", cents: -43000 }, { date: "2027-01-05", cents: 90000 }] });
  assert.equal(f.points.length, 31); assert.deepEqual(f.low, { date: "2027-01-04", cents: 50000 - 43000 - 12000 }); assert.equal(f.under.date, "2027-01-01"); assert.equal(f.end.cents, 50000 - 43000 + 90000 - 30000);
});
test("saving up", () => {
  assert.deepEqual(C.goal({ target: 90000, by: "2027-06-23", log: [{ cents: 30000 }] }, "2026-12-23"), { saved: 30000, rest: 60000, months: 6, each: 10000, done: false }); assert.equal(C.goal({ target: 100, by: "", log: [{ cents: 100 }] }, "2026-12-23").done, true);
});
test("shared bills: nothing gets lost, and the transfers settle everything", () => {
  const g = { people: ["Ich", "Lena", "Tom"], items: [{ cents: 1000, by: 0, for: [0, 1, 2] }, { cents: 4550, by: 1, for: [1, 2] }, { cents: 700, by: 2, for: [0] }], paid: [{ from: 2, to: 1, cents: 1000 }] }, b = C.shares(g);
  assert.equal(b.reduce((a, x) => a + x, 0), 0); assert.deepEqual(b, [1000 - 334 - 700, 4550 - 333 - 2275 - 1000, 700 - 333 - 2275 + 1000]); const t = C.settle(b), left = [...b]; t.forEach((x) => { left[x.from] += x.cents; left[x.to] -= x.cents; }); assert.ok(left.every((x) => x === 0)); assert.ok(t.length < 3);
  for (let i = 0; i < 300; i++) { const p = 2 + (i % 5), it = Array.from({ length: 7 }, (_, k) => ({ cents: 1 + ((i * 7919 + k * 104729) % 99999), by: (i + k) % p, for: Array.from({ length: p }, (_, q) => q).filter((q) => (i + q + k) % 3 || q === k % p) })), s = C.shares({ people: Array(p).fill(""), items: it }); assert.equal(s.reduce((a, x) => a + x, 0), 0); const l = [...s]; C.settle(s).forEach((x) => { l[x.from] += x.cents; l[x.to] -= x.cents; }); assert.ok(l.every((x) => x === 0)); }
});
test("account numbers and the bank transfer code", () => {
  assert.ok(C.ibanOk("DE89 3704 0044 0532 0130 00")); assert.ok(!C.ibanOk("DE89 3704 0044 0532 0130 01")); assert.ok(!C.ibanOk("DE89")); assert.ok(C.ibanOk("AT611904300234573201"));
  assert.equal(C.giro({ name: "Uma Beispiel", iban: "DE89370400440532013000", cents: 1250, text: "Pizza\nam Freitag" }), "BCD\n002\n1\nSCT\n\nUma Beispiel\nDE89370400440532013000\nEUR12.50\n\n\nPizza am Freitag"); assert.equal(C.giro({ name: "", iban: "DE89370400440532013000", cents: 1 }), null);
});
test("the year's tax: too much wage tax comes back", () => {
  // A second job in class VI: far too much is held back. 12 months at 900 and 700 euros.
  const m = [[900, 1], [700, 6]].map(([gross, taxClass]) => G.calculate({ gross, taxClass, category: "parttime", state: "BE", age: 25 }, rates).monthly), y = Object.fromEntries(["gross", "wageTax", "solidarity", "church", "pension", "health", "care", "unemployment"].map((k) => [k, m.reduce((a, x) => a + x[k] * 12, 0)]));
  const r = C.yearTax(y, rates, G.incomeTax); assert.equal(r.used, 1230); assert.deepEqual([r.paid, r.due, r.back], [1120.92, 720, 400.92]); assert.equal(r.base, Math.floor(19200 - 1230 - y.pension - r.cover - 36)); assert.equal(r.tax, G.incomeTax(r.base, rates));
  const more = C.yearTax({ ...y, km: 20, days: 200, home: 30, tools: 400 }, rates, G.incomeTax); assert.equal(more.commute, 1520); assert.equal(more.home, 180); assert.equal(more.used, 2100); assert.equal(more.more, 870); assert.ok(more.back > r.back);
  assert.equal(C.yearTax({ gross: 9000, wageTax: 0, pension: 837 }, rates, G.incomeTax).due, 0); assert.equal(C.yearTax({ km: 90, days: 220 }, rates, G.incomeTax).commute, 4500); assert.equal(C.yearTax({ km: 90, days: 220, car: true }, rates, G.incomeTax).commute, 7524); assert.equal(C.yearTax({ km: 30, days: 100 }, { ...rates, year: 2025 }, G.incomeTax).commute, 980);
});
test("one regular job with nothing to deduct: the year's tax is about what was held back", () => {
  const x = G.calculate({ gross: 2600, taxClass: 1, category: "employee", state: "BE", age: 25 }, rates).monthly, y = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v * 12])), r = C.yearTax(y, rates, G.incomeTax); assert.ok(Math.abs(r.back) < 60, `off by ${r.back}`);
});
test("last day for the tax return", () => { assert.equal(C.taxDay(2026, false), "2030-12-31"); assert.equal(C.taxDay(2026, true), "2027-08-02"); assert.equal(C.taxDay(2027, true), "2028-07-31"); });
test("loans, savings, VAT", () => {
  assert.deepEqual(C.loan({ cents: 1000000, rate: 6, months: 60 }), { each: 19333, total: 1159968, interest: 159968 }); assert.equal(C.loan({ cents: 12000, rate: 0, months: 12 }).each, 1000); assert.equal(C.payoff({ cents: 1000000, rate: 6, each: 19333 }), 60); assert.equal(C.payoff({ cents: 1000000, rate: 12, each: 9000 }), null);
  assert.deepEqual(C.savings({ start: 100000, each: 0, rate: 5, years: 2 }), { end: 110250, paid: 100000, interest: 10250 }); assert.equal(C.savings({ start: 0, each: 1000, rate: 0, years: 1 }).end, 12000); assert.deepEqual(C.vat(11900, 19, "gross"), { net: 10000, gross: 11900, tax: 1900 }); assert.deepEqual(C.vat(10000, 7, "net"), { net: 10000, gross: 10700, tax: 700 });
});

// Reads the finished picture back, step by step as a scanner would: format, mask, order of the words, error correction, text.
function scan(m) {
  const w = m.length, v = (w - 17) / 4, bit = (y, x) => (m[y][x] ? 1 : 0), E = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22][v], B = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9][v];
  const f1 = [0, 1, 2, 3, 4, 5].map((i) => bit(i, 8)).concat(bit(7, 8), bit(8, 8), bit(8, 7), [9, 10, 11, 12, 13, 14].map((i) => bit(8, 14 - i))), f2 = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => bit(8, w - 1 - i)).concat([8, 9, 10, 11, 12, 13, 14].map((i) => bit(w - 15 + i, 8)));
  assert.deepEqual(f1, f2, "both copies of the format agree"); const f = f1.reduce((a, b, i) => a | (b << i), 0) ^ 0x5412; let r = f; for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10); assert.equal(r, 0, "format is valid"); assert.equal(f >> 13, 0, "level M"); const mask = (f >> 10) & 7;
  const al = v === 1 ? [] : ({ 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50], 11: [6, 30, 54], 12: [6, 32, 58], 13: [6, 34, 62] })[v];
  const fixed = (y, x) => y === 6 || x === 6 || (y < 9 && x < 9) || (y < 9 && x > w - 9) || (y > w - 9 && x < 9) || (v > 6 && ((y < 6 && x > w - 12) || (x < 6 && y > w - 12))) || al.some((a) => al.some((b) => !((a === 6 && b === 6) || (a === 6 && b === al.at(-1)) || (a === al.at(-1) && b === 6)) && Math.abs(y - a) < 3 && Math.abs(x - b) < 3));
  const M = [(y, x) => (y + x) % 2 === 0, (y) => y % 2 === 0, (y, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0, (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0, (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0][mask];
  let s = "", up = true; for (let x = w - 1; x > 0; x -= 2) { if (x === 6) x--; for (let i = 0; i < w; i++) for (const c of [x, x - 1]) { const y = up ? w - 1 - i : i; if (!fixed(y, c)) s += bit(y, c) ^ (M(y, c) ? 1 : 0); } up = !up; }
  const words = s.match(/.{8}/g).map((b) => parseInt(b, 2)), total = words.length, small = Math.floor(total / B) - E, many = B - (total % B), blocks = Array.from({ length: B }, () => []); let k = 0;
  for (let i = 0; i <= small; i++) for (let b = 0; b < B; b++) if (i < small || b >= many) blocks[b].push(words[k++]); const datas = blocks.map((b) => [...b]); for (let i = 0; i < E; i++) for (let b = 0; b < B; b++) blocks[b].push(words[k++]);
  const mul = (a, b) => { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a = (a << 1) ^ (a & 128 ? 0x11d : 0); } return p; }; blocks.forEach((b) => { for (let i = 0, x = 1; i < E; i++, x = mul(x, 2)) assert.equal(b.reduce((a, c) => mul(a, x) ^ c, 0), 0, "error correction fits"); });
  const bits = datas.flat().map((b) => b.toString(2).padStart(8, "0")).join(""); assert.equal(bits.slice(0, 4), "0100"); const c = v < 10 ? 8 : 16, len = parseInt(bits.slice(4, 4 + c), 2); return new TextDecoder().decode(Uint8Array.from({ length: len }, (_, i) => parseInt(bits.substr(4 + c + i * 8, 8), 2)));
}
test("QR codes of every size can be read back", () => {
  for (const len of [1, 14, 15, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331]) { const t = Array.from({ length: len }, (_, i) => String.fromCharCode(33 + ((i * 31 + len) % 90))).join(""), m = Q.matrix(t); assert.equal(scan(m), t, `${len} characters`); }
  const pay = C.giro({ name: "Jörg Müßig", iban: "DE89370400440532013000", cents: 123456, text: "Miete für Dezember, danke!" }); assert.equal(scan(Q.matrix(pay)), pay); assert.throws(() => Q.matrix("x".repeat(332))); assert.match(Q.path("a").d, /^M4 4h1v1h-1z/);
});
console.log(`${n} checks of the sums passed.`);
