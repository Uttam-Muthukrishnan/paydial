// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Payslips in different layouts, all made up, turned into PDFs here and read back. node tests/payslip.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { createRequire } from "node:module";
import "../payslip.js";
import { tempSlip, page } from "./slip-pdf.mjs";
const { text, find, compare } = globalThis.PaydialSlip, G = createRequire(import.meta.url)("../api/v1/de-payroll.js"), calc = G.calculate; globalThis.GermanPayroll = G;
const rates = JSON.parse(readFileSync(new URL("../api/v1/de/2026.json", import.meta.url), "utf8"));
let n = 0; const check = async (name, fn) => { try { await fn(); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };
const de = (v) => v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// A PDF with Windows letters in Courier or Helvetica, the way payroll programs write them. items: [x, y, size, text]
function pdf(items, { packed = true, tj = false, extra = "" } = {}) {
  const esc = (s) => [...s].map((c) => { const k = c === "€" ? 0x80 : c.charCodeAt(0); return k > 126 || "()\\".includes(c) ? "\\" + k.toString(8).padStart(3, "0") : c; }).join("");
  const body = items.map(([x, y, z, t]) => `BT /F1 ${z} Tf ${x} ${y} Td ${tj ? `[${[...t].map((c) => `(${esc(c)})`).join(" 0 ")}] TJ` : `(${esc(t)}) Tj`} ET`).join("\n");
  const data = packed ? deflateSync(Buffer.from(body, "latin1")) : Buffer.from(body, "latin1"), out = [Buffer.from("%PDF-1.4\n")];
  const add = (s) => out.push(Buffer.from(s, "latin1"));
  add("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>\nendobj\n");
  add("3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n");
  add(`4 0 obj\n<< /Length ${data.length}${packed ? " /Filter /FlateDecode" : ""} >>\nstream\n`); out.push(data); add("\nendstream\nendobj\n");
  add(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n${extra}trailer\n<< /Root 1 0 R${extra ? " /Encrypt 9 0 R" : ""} >>\n%%EOF`);
  return new Uint8Array(Buffer.concat(out));
}
const right = (x, y, z, t) => [x - t.length * z * .6, y, z, t];

const mid = { category: "parttime", gross: 1240.8, taxClass: 1, state: "BE", age: 24, children: 0, church: false }, m = calc(mid, rates).monthly;
// Layout 1: one line per deduction, label left, base and rate in between, amount at the right, year sums in a last column.
const list = (v, o = {}) => {
  const rows = [["Lohnsteuer", v.wageTax], ["Solidaritätszuschlag", v.solidarity], ["Krankenversicherung", v.health, "8,75%"], ["Rentenversicherung", v.pension, "9,30%"], ["Arbeitslosenversicherung", v.unemployment, "1,30%"], ["Pflegeversicherung", v.care, "2,40%"]].filter((r) => r[1]);
  const it = [[40, 800, 10, "Muster GmbH"], [40, 780, 12, "Entgeltabrechnung für November 2026"], [40, 760, 8, "Steuerklasse 1"], [200, 760, 8, "Personalnummer 00417"], [40, 730, 9, "Stundenlohn"], right(260, 730, 9, "80,00"), right(330, 730, 9, "15,51"), right(420, 730, 9, de(v.gross)), [40, 700, 10, "Gesamtbrutto"], right(420, 700, 10, de(v.gross))];
  rows.forEach(([a, b, r], i) => { it.push([40, 680 - i * 14, 9, a]); if (r) it.push(right(330, 680 - i * 14, 9, r)); it.push(right(420, 680 - i * 14, 9, de(b) + (o.minus ? "-" : ""))); if (o.year) it.push(right(540, 680 - i * 14, 9, de(b * 11))); });
  it.push([40, 580, 10, "Nettoverdienst"], right(420, 580, 10, de(v.net)), [40, 560, 11, "Auszahlungsbetrag"], right(420, 560, 11, de(v.net) + " €")); return it;
};
await check("a list, amounts at the right", async () => {
  for (const o of [{}, { minus: true }]) for (const p of [{}, { packed: false }, { tj: true }]) {
    const s = find(await text(pdf(list(m, o), p)));
    assert.equal(s.adds, true); assert.equal(s.month, "2026-11"); assert.equal(s.taxClass, 1); assert.equal(s.hours, 80); assert.equal(s.rate, 15.51);
    for (const k of ["gross", "wageTax", "health", "care", "pension", "unemployment", "net"]) assert.equal(s[k] || 0, m[k], k); assert.equal(s.payout, m.net);
  }
});
// Layout 2: small labels above their boxes, everything in columns, tax and insurance side by side (as DATEV does).
await check("labels above the numbers, side by side", async () => {
  const v = calc({ ...mid, gross: 2400, church: true }, rates).monthly, box = (x, y, l, t) => [[x, y, 6, l], right(x + 62, y - 11, 9, t)];
  const it = [[40, 810, 9, "Abrechnung der Brutto/Netto-Bezüge für Dezember 2026"], ...box(40, 780, "St.Kl.", "1"), ...box(110, 780, "Konfession", "ev"),
    [40, 700, 8, "Gehalt"], right(520, 700, 9, "2.400,00"), ...box(460, 640, "Gesamt-Brutto", "2.400,00"),
    ...box(40, 600, "Steuer-Brutto", "2.400,00"), ...box(120, 600, "Lohnsteuer", de(v.wageTax)), ...box(200, 600, "Kirchensteuer", de(v.church)), ...box(280, 600, "Solidaritätszuschlag", de(v.solidarity)), ...box(460, 600, "Steuerrechtliche Abzüge", de(v.taxes)),
    ...box(40, 560, "KV-Brutto", "2.400,00"), ...box(120, 560, "KV-Beitrag", de(v.health)), ...box(200, 560, "RV-Beitrag", de(v.pension)), ...box(280, 560, "AV-Beitrag", de(v.unemployment)), ...box(360, 560, "PV-Beitrag", de(v.care)), ...box(460, 560, "SV-rechtliche Abzüge", de(v.insurance)),
    ...box(460, 500, "Netto-Verdienst", de(v.net)), ...box(460, 460, "Auszahlungsbetrag", de(v.net)), [40, 400, 8, "Verdienstbescheinigung"], ...box(40, 380, "Gesamt-Brutto", "26.400,00"), ...box(120, 380, "Lohnsteuer", "1.999,00")];
  const s = find(await text(pdf(it)));
  assert.equal(s.adds, true); assert.equal(s.month, "2026-12"); assert.equal(s.taxClass, 1);
  for (const k of ["gross", "wageTax", "church", "health", "care", "pension", "unemployment", "net"]) assert.equal(s[k], v[k], k);
});
await check("year sums beside the month's don't confuse it", async () => { const s = find(await text(pdf(list(m, { year: true })))); assert.equal(s.adds, true); for (const k of ["gross", "health", "pension", "net"]) assert.equal(s[k], m[k], k); });
await check("minijob: no deductions at all", async () => {
  const s = find(await text(pdf([[40, 780, 12, "Lohnabrechnung 10/2026"], [40, 760, 9, "Aushilfslohn Minijob"], [40, 740, 9, "Bruttolohn"], right(420, 740, 9, "520,00"), [40, 720, 9, "Nettolohn"], right(420, 720, 9, "520,00"), [40, 700, 9, "Auszahlung"], right(420, 700, 9, "520,00")])));
  assert.deepEqual([s.gross, s.net, s.payout, s.month, s.adds], [520, 520, 520, "2026-10", true]);
});

// Layout 3: temp work. 25 % night bonus free of tax, holiday, overtime, hours put on a time account, full contributions in the midijob range.
const temp = { ...mid, healthAdditionalRate: .0269, gross: 970.55, taxFree: 47.4, fullContributions: true }, tm = calc(temp, rates).monthly;
const lines = [["Normalstunden", 52.25, 15.8], ["Mehrarbeitsstunden", 3.5, 15.8], ["Urlaubstunden", 7, 16.2], ["AZK-Depotaufbau", -4.5, 15.8], ["Nachtzuschlag 25 %", 12, 3.95]];
const made = (more = {}) => tempSlip({ firm: "Muster Personal", month: "2026-11", lines, free: 47.4, off: { wageTax: tm.wageTax, health: tm.health, pension: tm.pension, unemployment: tm.unemployment, care: tm.care }, account: [2.25, 4.5, 0, 6.75], ...more });
await check("temp work: rates in per cent, cut-short names, a column for the year, a minus after the number", async () => {
  for (const more of [{}, { yearHead: "Jahreswerte" }, { wide: 8 }]) {
    const d = made(more), s = find(await text(d.pdf)); assert.equal(d.gross, 970.55); assert.equal(s.adds, true); assert.equal(s.month, "2026-11"); assert.equal(s.taxClass, 1);
    for (const k of ["gross", "health", "care", "pension", "unemployment", "net"]) assert.equal(s[k], tm[k], k); assert.equal(s.payout, tm.net);
    assert.deepEqual([s.taxed, s.insured], [923.15, 923.15]);
    assert.deepEqual(s.pay.map((p) => [p.k, p.n, p.r, p.s]), [["work", 52.25, 15.8, 825.55], ["over", 3.5, 15.8, 55.3], ["vacation", 7, 16.2, 113.4], ["account", -4.5, 15.8, -71.1], ["bonus", 12, 3.95, 47.4]]);
    assert.deepEqual([s.hours, s.rate, s.worked], [55.75, 15.8, 880.85]); assert.deepEqual(s.account, { before: 2.25, plus: 4.5, minus: 0, after: 6.75 });
  }
  const night = find(await text(made({ lines: lines.map((l) => (l[2] === 3.95 ? ["Nachtarbeit", 12, 3.95] : l)) }).pdf)); assert.equal(night.pay[4].k, "bonus", "a fraction of the hourly pay is a bonus, whatever it's called"); assert.equal(night.hours, 55.75);
  const taxOnly = find(await text(made({ insuredAll: true }).pdf)); assert.deepEqual([taxOnly.taxed, taxOnly.insured], [923.15, 970.55]);
  const wrong = find(await text(made({ account: [2.25, 4.5, 0, 9.75] }).pdf)); assert.equal(wrong.account, undefined, "a time account that doesn't add up isn't shown");
});
await check("temp work: the lines count only if they add up to the gross", async () => {
  const s = find(await text(page([[40, 780, 12, "Entgeltabrechnung für November 2026"], [40, 730, 9, "Stundenlohn"], [250, 730, 9, "40,00"], [330, 730, 9, "15,00"], [420, 730, 9, "600,00"], [40, 715, 9, "Prämie"], [420, 715, 9, "35,00"], [40, 700, 9, "Gesamtbrutto"], [420, 700, 9, "700,00"], [40, 680, 9, "Nettoverdienst"], [420, 680, 9, "700,00"]])));
  assert.equal(s.gross, 700); assert.equal(s.pay, undefined); assert.equal(s.worked, undefined); assert.equal(s.hours, 40);
});
await check("temp work: shifts are compared with the hours worked, contributions with the taxable part", async () => {
  const s = find(await text(made().pdf)), set = { ...mid, healthAdditionalRate: .0269 }, own = { gross: 880.85, hours: 55.75, shifts: 8 };
  const r = compare(s, own, set, rates); assert.deepEqual([r.workedOnly, r.grossOk, r.grossDiff, r.hoursDiff, r.taxFree, r.insuranceFree, r.other], [true, true, 0, 0, 47.4, 47.4, 0]);
  assert.equal(r.ok, false); assert.deepEqual(r.reasons.map((x) => [x.key, x.slip]), [["full", true]]); assert.equal(r.reasons.solved, true);
  assert.equal(r.reasons[0].more, Math.round((tm.insurance - calc({ ...temp, fullContributions: false }, rates).monthly.insurance) * 100) / 100); assert.ok(r.reasons[0].more > 50);
  assert.equal(compare(s, own, { ...set, fullContributions: true }, rates).ok, true, "with a regular pay above the range everything is right");
  const both = compare(s, null, { ...mid, healthAdditionalRate: .029 }, rates); assert.deepEqual(both.reasons.map((x) => x.key), ["full", "extraRate"]); assert.equal(both.reasons[1].slip, .0269); assert.equal(both.reasons.solved, true);
  const midi = compare({ ...calc({ ...temp, fullContributions: false }, rates).monthly, taxed: 923.15 }, null, { ...set, fullContributions: true }, rates); assert.deepEqual(midi.reasons.map((x) => [x.key, x.slip]), [["full", false]]); assert.equal(midi.reasons.solved, true);
  const whole = compare(s, { gross: 970.55, hours: 62.75, shifts: 9 }, set, rates); assert.deepEqual([whole.workedOnly, whole.grossOk], [false, true], "holiday entered as shifts: the whole gross fits");
  assert.equal(compare({ ...s, pay: undefined, worked: undefined }, own, set, rates).grossOk, false);
});

await check("a match is a match", () => {
  const r = compare({ ...m, hours: 80 }, { gross: 1240.8, hours: 80, shifts: 12 }, mid, rates);
  assert.equal(r.ok, true); assert.equal(r.net.ok, true); assert.equal(r.grossOk, true); assert.equal(r.other, 0); assert.equal(r.reasons.length, 0);
});
await check("missing hours are found", () => { const r = compare({ ...m, hours: 80 }, { gross: 1302.84, hours: 84, shifts: 12 }, mid, rates); assert.equal(r.grossOk, false); assert.equal(r.grossDiff, -62.04); assert.equal(r.hoursDiff, -4); });
await check("other deductions are found", () => assert.equal(compare({ ...m, net: m.net - 25 }, null, mid, rates).other, 25));
await check("differences are explained by the setting behind them", () => {
  const big = { ...mid, gross: 2400 };
  for (const [change, key, slip] of [[{ taxClass: 5 }, "taxClass", 5], [{ church: true }, "church", true], [{ healthAdditionalRate: .0245 }, "extraRate", .0245], [{ children: 1, childrenUnder25: 1 }, "children", 1], [{ category: "student" }, "category", "student"]]) {
    const r = compare({ ...calc({ ...big, ...change }, rates).monthly }, null, big, rates);
    assert.equal(r.ok, false, key); const hit = r.reasons.find((x) => x.key === key); assert.ok(hit, `${key} not found: ${JSON.stringify(r.reasons)}`); assert.equal(hit.slip, slip); assert.equal(r.reasons.solved, true, key);
  }
  const wrong = calc(big, rates).monthly, r = compare({ ...wrong, pension: wrong.pension + 40, net: wrong.net - 40 }, null, big, rates); // a real mistake: no setting explains it
  assert.equal(r.reasons.solved, false); assert.deepEqual(r.lines.filter((l) => !l.ok).map((l) => l.key), ["pension"]);
});
await check("minijob: opting out of the pension is recognised, both ways", () => {
  const mini = { ...mid, category: "minijob", gross: 520 }, off = { ...mini, minijobPensionOptOut: true };
  for (const [slip, set, want] of [[off, mini, true], [mini, off, false]]) { const r = compare(calc(slip, rates).monthly, null, set, rates); assert.equal(r.ok, false); assert.deepEqual(r.reasons.map((x) => [x.key, x.slip]), [["optOut", want]]); assert.equal(r.reasons.solved, true); }
});
await check("other files are refused with a reason", async () => {
  const enc = new TextEncoder();
  await assert.rejects(() => text(enc.encode("hello")), (e) => e.code === "notpdf");
  await assert.rejects(() => text(pdf([[40, 700, 9, "Scan"]])), (e) => e.code === "picture");
  await assert.rejects(() => text(pdf(list(m), { extra: "9 0 obj\n<< /Filter /Standard /V 4 >>\nendobj\n" })), (e) => e.code === "locked");
  await assert.rejects(() => text(new Uint8Array(11 * 1024 * 1024)), (e) => e.code === "big");
  // Damaged files end with an error or with nothing, never with a hang.
  const ok = pdf(list(m)); for (let k = 0; k < 60; k++) { const b = ok.slice(); for (let q = 0; q < 12; q++) b[(k * 7919 + q * 104729) % b.length] = (k * 31 + q) & 255; try { find(await text(b)); } catch (e) { assert.ok(e instanceof Error); } }
});
console.log(`${n} payslip checks passed.`);
