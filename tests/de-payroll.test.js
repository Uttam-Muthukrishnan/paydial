// Checks the German payroll API against known 2026 results.
// Run with: node tests/de-payroll.test.js   (no packages needed)
"use strict";
const assert = require("assert");
const path = require("path");
const G = require(path.join(__dirname, "..", "api", "v1", "de-payroll.js"));
const R = require(path.join(__dirname, "..", "api", "v1", "de", "2026.json"));
const index = require(path.join(__dirname, "..", "api", "v1", "index.json"));

let passed = 0;
function check(name, fn) {
  try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n  ${e.message}`); process.exitCode = 1; }
}
const calc = (i) => G.calculate(Object.assign({ age: 30 }, i), R);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: got ${a}, expected ${b} (±${tol})`);

check("index points at every rates file", () => {
  Object.values(index.countries.DE.years).forEach((f) => require(path.join(__dirname, "..", "api", "v1", f)));
  assert.strictEqual(index.countries.DE.latest, Math.max(...Object.keys(index.countries.DE.years).map(Number)));
});
check("§ 32a tariff 2026", () => {
  assert.strictEqual(G.incomeTax(12348, R), 0);
  assert.strictEqual(G.incomeTax(12349, R), 0);
  assert.strictEqual(G.incomeTax(17799, R), 1034);
  assert.strictEqual(G.incomeTax(69878, R), 18213);
  assert.strictEqual(G.incomeTax(100000, R), 30864);
  assert.strictEqual(G.incomeTax(300000, R), 115529);
});
// Wage tax check values for 2026 (class I, no children, statutory insurance, average extra rate).
check("class I, 3,500 € a month", () => {
  const r = calc({ gross: 3500 });
  assert.strictEqual(r.monthly.wageTax, 405.5);
  assert.strictEqual(r.monthly.net, 2333.25);
});
check("class I, 9,000 € a month, with solidarity surcharge in the phase-in zone", () => {
  const r = calc({ gross: 9000 });
  assert.strictEqual(r.monthly.wageTax, 2212.75);
  assert.strictEqual(r.monthly.solidarity, 61.51);
});
check("classes V and VI, 40,000 € a year", () => {
  near(calc({ gross: 40000 / 12, taxClass: 5 }).yearly.wageTax, 8720, 1, "class V");
  near(calc({ gross: 40000 / 12, taxClass: 6 }).yearly.wageTax, 9218, 1, "class VI");
});
check("insurance ceilings", () => {
  const r = calc({ gross: 12000 });
  assert.strictEqual(r.monthly.pension, 785.85);
  assert.strictEqual(r.monthly.health, 508.59);
});
check("care insurance: childless surcharge, children, Saxony", () => {
  assert.strictEqual(calc({ gross: 3500 }).monthly.care, 84);
  assert.strictEqual(calc({ gross: 3500, age: 22 }).monthly.care, 63);
  assert.strictEqual(calc({ gross: 3500, children: 3 }).monthly.care, 45.5);
  assert.strictEqual(calc({ gross: 3500, state: "SN" }).monthly.care, 101.5);
});
check("minijob", () => {
  const r = calc({ category: "minijob", gross: 603 });
  assert.strictEqual(r.appliedRules, "minijob");
  assert.strictEqual(r.monthly.wageTax, 0);
  assert.strictEqual(r.monthly.pension, 21.71);
  assert.strictEqual(calc({ category: "minijob", gross: 603.01 }).appliedRules, "midi");
});
check("midijob range is continuous at both ends", () => {
  assert.strictEqual(calc({ category: "parttime", gross: 603.01 }).monthly.insurance, 0);
  const top = calc({ category: "parttime", gross: 2000 }), above = calc({ category: "parttime", gross: 2000.01 });
  near(top.monthly.insurance, above.monthly.insurance, 0.02, "insurance at 2,000 €");
  assert.strictEqual(calc({ category: "parttime", gross: 1200 }).monthly.pension, 79.49);
});
check("working student pays only pension insurance", () => {
  const r = calc({ category: "student", gross: 2500 });
  assert.strictEqual(r.monthly.pension, 232.5);
  assert.strictEqual(r.monthly.health + r.monthly.care + r.monthly.unemployment, 0);
});
check("apprentice up to 325 € pays nothing", () => {
  assert.strictEqual(calc({ category: "apprentice", gross: 300 }).monthly.net, 300);
});
check("zero pay", () => {
  const r = calc({ gross: 0 });
  assert.strictEqual(r.monthly.net, 0);
  assert.strictEqual(r.monthly.insurance, 0);
});
check("net to gross", () => {
  [1500, 2000, 4321.5].forEach((net) => {
    const r = G.grossForNet(net, { category: "employee", age: 30 }, R);
    assert.ok(r.monthly.net >= net && r.monthly.net - net < 1, `net ${net}: got ${r.monthly.net}`);
  });
});
check("tax class finder", () => {
  assert.strictEqual(G.findTaxClass({}).taxClass, 1);
  assert.strictEqual(G.findTaxClass({ singleParent: true }).taxClass, 2);
  assert.strictEqual(G.findTaxClass({ married: true }).taxClass, 3);
  assert.strictEqual(G.findTaxClass({ married: true, partnerWorks: true }).taxClass, 4);
  assert.strictEqual(G.findTaxClass({ married: true, partnerWorks: true, yourShare: 0.3 }).taxClass, 5);
  assert.strictEqual(G.findTaxClass({ secondJob: true }).taxClass, 6);
});
check("bad input is refused clearly", () => {
  assert.throws(() => calc({ gross: 1000, state: "XX" }), /Unknown state/);
  assert.throws(() => calc({ gross: 1000, category: "boss" }), /Unknown category/);
});

check("pay periods: calendar month, paid on the last day", () => {
  const p = G.payPeriod("2026-12-20", { periodEnd: 0, payDay: 0 });
  assert.strictEqual(p.start, "2026-12-01"); assert.strictEqual(p.end, "2026-12-31");
  assert.strictEqual(p.payday, "2026-12-31"); assert.strictEqual(p.taxYear, 2026);
  // 28 Feb 2026 is a Saturday, so pay moves to Friday 27 Feb.
  assert.strictEqual(G.payPeriod("2026-02-10", {}).payday, "2026-02-27");
  assert.strictEqual(G.payPeriod("2026-02-10", { weekendEarlier: false }).payday, "2026-02-28");
});
check("pay periods: 16th to 15th, paid on the 20th", () => {
  const a = G.payPeriod("2026-12-10", { periodEnd: 15, payDay: 20 });
  assert.deepStrictEqual([a.start, a.end, a.payday], ["2026-11-16", "2026-12-15", "2026-12-18"]); // 20 Dec is a Sunday
  const b = G.payPeriod("2026-12-16", { periodEnd: 15, payDay: 20 });
  assert.deepStrictEqual([b.start, b.end, b.taxYear], ["2026-12-16", "2027-01-15", 2027]);
});
check("pay periods: calendar month, paid on the 15th of the next month", () => {
  const open = G.openPayPeriods("2027-01-05", { periodEnd: 0, payDay: 15 });
  assert.strictEqual(open.length, 2);
  assert.deepStrictEqual([open[0].start, open[0].end, open[0].payday, open[0].current], ["2026-12-01", "2026-12-31", "2027-01-15", false]);
  assert.deepStrictEqual([open[1].start, open[1].payday, open[1].current], ["2027-01-01", "2027-02-15", true]);
  assert.strictEqual(G.openPayPeriods("2027-01-16", { periodEnd: 0, payDay: 15 }).length, 1);
});
check("pay periods: short months and year end", () => {
  const p = G.payPeriod("2027-02-28", { periodEnd: 0, payDay: 31 });
  assert.deepStrictEqual([p.start, p.end, p.payday], ["2027-02-01", "2027-02-28", "2027-02-26"]); // 28 Feb 2027 is a Sunday
  const q = G.payPeriod("2026-12-31", { periodEnd: 28, payDay: 5 });
  assert.deepStrictEqual([q.start, q.end, q.payday], ["2026-12-29", "2027-01-28", "2027-02-05"]);
});

console.log(`${passed} checks passed${process.exitCode ? ", some failed" : ""}.`);
