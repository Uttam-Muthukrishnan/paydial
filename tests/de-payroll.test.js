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
check("2027: new insurance figures, wage tax still by the 2026 tables", () => {
  const N = require(path.join(__dirname, "..", "api", "v1", "de", "2027.json"));
  const c27 = (i) => G.calculate(Object.assign({ age: 30 }, i), N);
  assert.strictEqual(c27({ gross: 3500 }).monthly.wageTax, 405.5);           // same as 2026
  assert.strictEqual(c27({ gross: 3500 }).monthly.care, 94.5);               // 1.8% + 0.9%
  assert.strictEqual(c27({ gross: 3500, children: 1 }).monthly.care, 63);
  assert.strictEqual(c27({ gross: 12000 }).monthly.pension, 823.05);         // 8,850 € x 9.3%
  assert.strictEqual(c27({ gross: 12000 }).monthly.health, 557.82);          // 6,375 € x 7.3% = 465.38, x 1.45% = 92.44: rounded one by one
  assert.strictEqual(c27({ gross: 12000 }).monthly.wageTax, calc({ gross: 12000 }).monthly.wageTax);
  assert.strictEqual(c27({ gross: 633, category: "minijob" }).appliedRules, "minijob");
  assert.strictEqual(c27({ gross: 620, category: "parttime" }).appliedRules, "minijob");
  assert.strictEqual(c27({ gross: 633.01, category: "parttime", children: 1 }).monthly.insurance, 0);
  near(c27({ gross: 2000 }).monthly.insurance, c27({ gross: 2000.01 }).monthly.insurance, 0.02, "insurance at 2,000 €");
  assert.strictEqual(N.midijob.factorF, Math.round(0.325 / 0.423 * 1e4) / 1e4);
  assert.strictEqual(Math.ceil(N.minimumWage * 130 / 3), N.minijob.limitMonthly); // § 8 Abs. 1a SGB IV
});
check("minijob", () => {
  const r = calc({ category: "minijob", gross: 603 });
  assert.strictEqual(r.appliedRules, "minijob");
  assert.strictEqual(r.monthly.wageTax, 0);
  assert.strictEqual(r.monthly.pension, 21.71);
  assert.strictEqual(calc({ category: "minijob", gross: 603.01 }).appliedRules, "midi");
});
check("midijob range is continuous at both ends", () => {
  assert.strictEqual(calc({ category: "parttime", gross: 603.01, children: 1 }).monthly.insurance, 0);
  assert.strictEqual(calc({ category: "parttime", gross: 603.01 }).monthly.insurance, 2.39); // the surcharge without children: 0.6% of 0.6619 x 603 €
  const top = calc({ category: "parttime", gross: 2000 }), above = calc({ category: "parttime", gross: 2000.01 });
  near(top.monthly.insurance, above.monthly.insurance, 0.02, "insurance at 2,000 €");
  assert.strictEqual(calc({ category: "parttime", gross: 1200 }).monthly.pension, 79.49);
});
// Published worked example for 2026: 1,200 €, one child, 2.9% extra rate.
check("midijob: a published example, part by part", () => {
  const r = calc({ category: "parttime", gross: 1200, children: 1, healthAdditionalRate: 0.029 });
  assert.deepStrictEqual([r.details.insuranceBase, r.details.totalInsuranceBase], [854.69, 1083.25]);
  assert.deepStrictEqual([r.monthly.health, r.monthly.care, r.monthly.pension, r.monthly.unemployment, r.monthly.insurance], [74.78, 15.38, 79.49, 11.11, 180.76]);
  near(r.monthly.employerContributions, 277.44, 0.02, "employer");
});
check("midijob: the surcharge without children comes from the total base, the discount from the employee's", () => {
  const one = calc({ category: "parttime", gross: 1200, children: 1 }).monthly.care;
  near(calc({ category: "parttime", gross: 1200 }).monthly.care, one + 1083.25 * 0.006, 0.01, "no children");
  near(calc({ category: "parttime", gross: 1200, children: 3 }).monthly.care, one - 854.69 * 0.005, 0.01, "three children");
});
check("a short month with regular pay above the midijob range: full contributions", () => {
  const r = calc({ category: "parttime", gross: 900, healthAdditionalRate: 0.0329, fullContributions: true });
  assert.strictEqual(r.appliedRules, "regular");
  assert.deepStrictEqual([r.monthly.health, r.monthly.care, r.monthly.pension, r.monthly.unemployment], [80.51, 21.6, 83.7, 11.7]);
  assert.strictEqual(calc({ category: "parttime", gross: 500, fullContributions: true }).appliedRules, "regular");
  assert.strictEqual(calc({ category: "student", gross: 900, fullContributions: true }).monthly.pension, 83.7);
  assert.strictEqual(calc({ category: "minijob", gross: 500, fullContributions: true }).appliedRules, "minijob");
  assert.deepStrictEqual(calc({ gross: 2500, fullContributions: true }).monthly, calc({ gross: 2500 }).monthly);
});
check("tax-free night bonuses are paid out in full", () => {
  const a = calc({ gross: 2600, taxFree: 100 }).monthly, b = calc({ gross: 2500 }).monthly;
  for (const k of ["wageTax", "pension", "health", "care", "unemployment", "insurance"]) assert.strictEqual(a[k], b[k], k);
  near(a.net, b.net + 100, 0.001, "net"); assert.strictEqual(a.gross, 2600);
  // Above 25 € an hour the bonus is free of tax but not of contributions.
  const c = calc({ gross: 2600, taxFree: 100, insuranceFree: 0 }).monthly; assert.strictEqual(c.wageTax < calc({ gross: 2600 }).monthly.wageTax, true); assert.strictEqual(c.pension, 241.8);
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

check("care insurance: children over 25 end the surcharge but give no discount", () => {
  assert.strictEqual(calc({ gross: 3500, children: 3, childrenUnder25: 0 }).monthly.care, 63);   // 1.8%
  assert.strictEqual(calc({ gross: 3500, children: 3, childrenUnder25: 2 }).monthly.care, 54.25); // 1.8% - 0.25%
});
check("class V and VI thresholds (2026 flowchart)", () => {
  assert.deepStrictEqual([R.wageTax.class56.w1, R.wageTax.class56.w2, R.wageTax.class56.w3], [14071, 34939, 222260]);
  const a = calc({ gross: 6000, taxClass: 5 }).yearly.wageTax, b = calc({ gross: 6000, taxClass: 1 }).yearly.wageTax;
  assert.ok(a > b, "class V pays more than class I");
});
check("notes say what applies, and nothing misleading", () => {
  assert.ok(!calc({ gross: 400, taxClass: 6 }).notes.some((n) => /class VI/.test(n)), "no class VI note on a minijob");
  assert.ok(calc({ gross: 3000, taxClass: 2 }).notes.some((n) => /class II needs a child/.test(n)));
});
check("monthly figures add up", () => {
  [800, 1500, 3500, 7000, 12000].forEach((g) => [1, 3, 5, 6].forEach((c) => {
    const m = calc({ gross: g, taxClass: c, church: true }).monthly;
    near(m.gross - m.taxes - m.insurance, m.net, 0.011, `net at ${g} class ${c}`);
    assert.ok(m.net > 0 && m.net <= m.gross, `net within gross at ${g} class ${c}`);
  }));
});
check("more gross never means less net (regular jobs, class I)", () => {
  let prev = -1;
  for (let g = 2001; g <= 15000; g += 37) {
    const n = calc({ gross: g }).monthly.net;
    assert.ok(n >= prev - 0.01, `net fell at ${g}: ${prev} -> ${n}`);
    prev = n;
  }
});

check("paydays skip nationwide public holidays", () => {
  const pay = (date, s) => G.payPeriod(date, s).payday;
  assert.strictEqual(pay("2026-12-10", { periodEnd: 15, payDay: 1 }), "2026-12-31");  // Fri 1 Jan 2027 (New Year) -> Thu 31 Dec
  assert.strictEqual(pay("2026-03-10", { periodEnd: 0, payDay: 3 }), "2026-04-02");   // Fri 3 Apr 2026 (Good Friday) -> Thu 2 Apr
  assert.strictEqual(pay("2026-11-10", { periodEnd: 0, payDay: 25 }), "2026-12-24");  // Fri 25 Dec -> Thu 24 Dec
  assert.strictEqual(pay("2026-09-10", { periodEnd: 0, payDay: 3 }), "2026-10-02");   // Sat 3 Oct -> Fri 2 Oct
  assert.strictEqual(pay("2026-04-10", { periodEnd: 0, payDay: 1 }), "2026-04-30");   // Fri 1 May -> Thu 30 Apr
  assert.strictEqual(pay("2026-04-10", { periodEnd: 0, payDay: 25 }), "2026-05-22");   // Mon 25 May (Whit Monday) -> Fri 22 May
  assert.strictEqual(pay("2026-04-10", { periodEnd: 0, payDay: 25, weekendEarlier: false }), "2026-05-25");
});

console.log(`${passed} checks passed${process.exitCode ? ", some failed" : ""}.`);
