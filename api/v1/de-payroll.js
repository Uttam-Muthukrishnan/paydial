/*!
 * German payroll API (de-payroll.js), v1
 * Gross-to-net (Brutto → Netto) and net-to-gross for employees in Germany:
 * wage tax (Lohnsteuer), solidarity surcharge, church tax and the employee's
 * social insurance (pension, unemployment, health, long-term care), for regular
 * jobs, part-time midijobs, minijobs, working students and apprentices, plus a
 * tax class finder.
 *
 * Independent of Verdiento: no dependencies, works in browsers and Node.js.
 * All yearly figures come from a rates file (api/v1/de/<year>.json), so a new
 * year only needs a new file, not new code.
 *
 * Results are estimates for planning. They follow the official wage tax
 * rules closely but are not a payslip or tax advice.
 *
 * License: MIT (see LICENSE in the repository).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GermanPayroll = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const VERSION = "1.0.0";
  const CATEGORIES = ["employee", "parttime", "minijob", "student", "apprentice"];
  const r2 = (n) => Math.round(n * 100) / 100;
  // Contributions are rounded part by part (general rate, extra rate, surcharge …), half a cent upwards.
  const cents = (n) => Math.round(n * 100 + 1e-6) / 100;
  const floorCent = (n) => Math.floor(n * 100 + 1e-7) / 100;

  /* ---------------- income tax tariff, § 32a EStG ---------------- */
  function tariff(zve, rates) {
    const t = rates.incomeTax, x = Math.floor(Math.max(0, zve));
    let tax;
    if (x <= t.basicAllowance) tax = 0;
    else if (x <= t.zone2.to) { const y = (x - t.basicAllowance) / 10000; tax = (t.zone2.a * y + t.zone2.b) * y; }
    else if (x <= t.zone3.to) { const z = (x - t.zone3.from) / 10000; tax = (t.zone3.a * z + t.zone3.b) * z + t.zone3.c; }
    else if (x <= t.zone4.to) tax = t.zone4.rate * x - t.zone4.minus;
    else tax = t.zone5.rate * x - t.zone5.minus;
    return Math.floor(tax);
  }

  // Tax classes V and VI: § 39b Abs. 2 Satz 7 EStG.
  function tariffClass56(zve, rates) {
    const c = rates.wageTax.class56;
    const up = (zx) => {
      const diff = (tariff(zx * 1.25, rates) - tariff(zx * 0.75, rates)) * 2;
      return Math.max(diff, Math.floor(zx * c.minRate));
    };
    const x = Math.floor(Math.max(0, zve));
    if (x > c.w2) {
      let st = up(c.w2);
      if (x > c.w3) st += (c.w3 - c.w2) * 0.42 + (x - c.w3) * 0.45;
      else st += (x - c.w2) * 0.42;
      return Math.floor(st);
    }
    let st = up(x);
    if (x > c.w1) st = Math.min(st, up(c.w1) + (x - c.w1) * 0.42);
    return Math.floor(st);
  }

  /* ---------------- social insurance ---------------- */
  function careParts(p, rates) {
    const c = rates.socialInsurance.care;
    return {
      half: c.rate / 2 + (p.state === "SN" ? c.saxonyEmployeeExtra : 0),
      surcharge: p.children === 0 && p.age >= c.childlessSurchargeFromAge ? c.childlessSurcharge : 0,
      // The discount counts only children under 25; the surcharge is dropped for any child, of any age.
      discount: p.childrenUnder25 >= c.discountFromChild ? c.discountPerChild * (Math.min(p.childrenUnder25, c.discountMaxChildren) - 1) : 0,
    };
  }
  function careEmployeeRate(p, rates) {
    const k = careParts(p, rates);
    return Math.max(0, k.half + k.surcharge - k.discount);
  }

  function socialInsurance(p, rates, kind) {
    const si = rates.socialInsurance, g = p.gross;
    const healthHalf = (si.health.rate + p.healthAdditionalRate) / 2;
    const careAN = careEmployeeRate(p, rates), care = careParts(p, rates);
    const out = { pension: 0, unemployment: 0, health: 0, care: 0, employer: 0, base: g, totalBase: g, rates: {} };
    if (g <= 0) return out;

    if (kind === "minijob") {
      const optOut = !!p.minijobPensionOptOut;
      // Below 175 € the pension contribution is worked out on a 175 € minimum base.
      if (!optOut) out.pension = r2(g >= 175 ? g * rates.minijob.employeePensionRate : 175 * si.pension.rate - g * 0.15);
      // Employer: 15% pension, health (13%, from 2027 17.5%; if statutorily insured), 2% flat tax.
      out.employer = r2(g * (0.15 + (rates.minijob.employerHealthRate || 0.13) + rates.minijob.employerFlatTax));
      out.rates = { pension: optOut ? 0 : rates.minijob.employeePensionRate };
      return out;
    }

    // Bases. In the midijob range the employee pays on a reduced base (§ 20 Abs. 2a SGB IV).
    const mj = rates.midijob;
    // Working students in the midijob range also get the reduced pension base.
    const inMidi = kind === "midi" || (kind === "student" && g <= mj.upperMonthly && !p.fullContributions);
    const anBase = inMidi ? (mj.upperMonthly / (mj.upperMonthly - (mj.lowerMonthly - 0.01))) * (g - (mj.lowerMonthly - 0.01)) : g;
    const G = mj.lowerMonthly - 0.01, F = mj.factorF;
    const totalBase = inMidi ? F * G + ((mj.upperMonthly / (mj.upperMonthly - G)) - (G / (mj.upperMonthly - G)) * F) * (g - G) : g;
    out.base = r2(anBase); out.totalBase = r2(totalBase);

    const capH = (b) => Math.min(b, si.health.ceilingMonthly);
    const capP = (b) => Math.min(b, si.pension.ceilingMonthly);
    const lowEarner = kind === "apprentice" && g <= si.lowEarnerLimitMonthly;

    const pensionAN = si.pension.rate / 2, unempAN = si.unemployment.rate / 2;
    if (kind === "student") {
      // Working student (Werkstudent): only pension insurance through the job.
      out.pension = lowEarner ? 0 : cents(capP(anBase) * pensionAN);
      out.employer = r2(capP(totalBase) * si.pension.rate - out.pension);
      out.rates = { pension: pensionAN };
      return out;
    }

    if (!lowEarner) {
      out.pension = cents(capP(anBase) * pensionAN);
      out.unemployment = cents(capP(anBase) * unempAN);
      out.health = r2(cents(capH(anBase) * si.health.rate / 2) + cents(capH(anBase) * p.healthAdditionalRate / 2));
      // In the midijob range the surcharge without children is taken from the total base, the discount for children from the employee's.
      out.care = r2(Math.max(0, cents(capH(anBase) * care.half) + cents(capH(totalBase) * care.surcharge) - cents(capH(anBase) * care.discount)));
    }
    const total = capP(totalBase) * (si.pension.rate + si.unemployment.rate) +
      capH(totalBase) * (healthHalf * 2 + si.care.rate + care.surcharge) - capH(anBase) * care.discount;
    out.employer = r2(Math.max(0, total - (out.pension + out.unemployment + out.health + out.care)));
    out.rates = { pension: pensionAN, unemployment: unempAN, health: healthHalf, care: careAN };
    return out;
  }

  /* ---------------- wage tax (Lohnsteuer) ---------------- */
  function wageTax(p, rates, sv, kind) {
    // The wage tax tables can lag behind the insurance figures (January 2027: tables of 2026), so they may bring their own.
    const wt = rates.wageTax, pr = wt.provision, si = wt.insuranceFigures || rates.socialInsurance;
    const cls = p.taxClass;
    const yearly = p.gross * 12;

    // Vorsorgepauschale: what the employee pays into insurance, as allowed by § 39b EStG.
    let vsp = 0;
    if (kind === "student") {
      vsp = sv.pension * 12;
    } else if (kind === "midi") {
      const kvpv = (sv.health + sv.care) * 12;
      vsp = sv.pension * 12 + Math.max(kvpv, Math.min(kvpv + sv.unemployment * 12, pr.healthCareUnemploymentCap));
    } else {
      const capP = Math.min(yearly, si.pension.ceilingMonthly * 12);
      const capH = Math.min(yearly, si.health.ceilingMonthly * 12);
      const careRate = careEmployeeRate(p, { socialInsurance: si });
      const kv = capH * (pr.healthRateReduced + p.healthAdditionalRate / 2);
      const pv = capH * careRate;
      const av = capP * pr.unemploymentRate;
      vsp = capP * pr.pensionRate + Math.max(kv + pv, Math.min(kv + pv + av, pr.healthCareUnemploymentCap));
    }
    vsp = Math.ceil(vsp);

    let allowances = 0;
    if (cls !== 6) allowances += wt.employeeAllowance + wt.specialExpensesAllowance;
    if (cls === 2) allowances += wt.singleParentRelief + Math.max(0, p.children - 1) * wt.singleParentReliefPerExtraChild;

    const zve = Math.max(0, Math.floor(yearly - allowances - vsp));
    const taxFor = (z) => (cls === 3 ? 2 * tariff(Math.floor(z / 2), rates) : cls >= 5 ? tariffClass56(z, rates) : tariff(z, rates));
    const st = taxFor(zve);

    // Child allowances only lower the solidarity surcharge and church tax.
    const counter = p.childAllowanceCounter;
    const kfb = cls <= 3 ? counter * wt.childAllowancePerChild : cls === 4 ? counter * wt.childAllowancePerChild / 2 : 0;
    const stKids = taxFor(Math.max(0, zve - kfb));

    const s = rates.solidarity;
    const threshold = cls === 3 ? s.thresholdJoint : s.threshold;
    const soliYear = stKids <= threshold ? 0 : Math.min(stKids * s.rate, (stKids - threshold) * s.phaseInRate);
    const churchRate = (rates.churchTax.byState[p.state] ?? rates.churchTax.default);
    const churchYear = p.church ? stKids * churchRate : 0;

    return {
      taxableYearly: zve,
      provisionYearly: vsp,
      allowancesYearly: allowances,
      wageTax: floorCent(st / 12),
      solidarity: floorCent(soliYear / 12),
      church: floorCent(churchYear / 12),
      churchRate: p.church ? churchRate : 0,
    };
  }

  /* ---------------- public: gross → net ---------------- */
  function normalise(input, rates) {
    const p = Object.assign({
      category: "employee", gross: 0, taxClass: 1, state: "BE", church: false,
      age: 25, children: 0, childrenUnder25: null, childAllowanceCounter: null,
      healthAdditionalRate: rates.socialInsurance.health.averageAdditionalRate,
      minijobPensionOptOut: false, fullContributions: false, taxFree: 0, insuranceFree: null,
    }, input || {});
    p.gross = Math.max(0, Number(p.gross) || 0);
    // Bonuses for nights, Sundays and holidays (§ 3b EStG, § 1 SvEV) are paid out without deductions.
    const part = (v) => Math.min(p.gross, Math.max(0, Number(v) || 0));
    p.taxFree = part(p.taxFree);
    p.insuranceFree = p.insuranceFree == null || p.insuranceFree === "" ? p.taxFree : part(p.insuranceFree);
    p.fullContributions = !!p.fullContributions;
    p.taxClass = Math.min(6, Math.max(1, parseInt(p.taxClass, 10) || 1));
    p.children = Math.max(0, parseInt(p.children, 10) || 0);
    p.age = Math.max(14, Math.min(99, parseInt(p.age, 10) || 25));
    p.childrenUnder25 = p.childrenUnder25 == null || p.childrenUnder25 === "" ? p.children : Math.min(p.children, Math.max(0, parseInt(p.childrenUnder25, 10) || 0));
    if (!CATEGORIES.includes(p.category)) throw new Error(`Unknown category "${p.category}". Use one of: ${CATEGORIES.join(", ")}.`);
    if (!rates.states[p.state]) throw new Error(`Unknown state "${p.state}". Use a two-letter code such as BE or BY.`);
    if (p.childAllowanceCounter == null) p.childAllowanceCounter = p.childrenUnder25 * ([3, 4, 5].includes(p.taxClass) ? 1 : 0.5);
    p.healthAdditionalRate = Number(p.healthAdditionalRate);
    if (!(p.healthAdditionalRate >= 0 && p.healthAdditionalRate < 0.1)) p.healthAdditionalRate = rates.socialInsurance.health.averageAdditionalRate;
    return p;
  }

  // Which rules actually apply, given the category and the pay.
  function applicableKind(p, rates) {
    const notes = [];
    const limit = rates.minijob.limitMonthly, upper = rates.midijob.upperMonthly;
    // The regular monthly pay decides, not a single month. Whoever regularly earns more pays in full in a short month too.
    const full = p.fullContributions && p.gross <= upper;
    if (p.category === "minijob" && p.gross > limit) {
      notes.push(`Above ${limit} € a month this is no longer a minijob, so it's calculated as a part-time job.`);
      return { kind: p.gross <= upper && !full ? "midi" : "regular", notes };
    }
    if (p.gross <= limit && p.category !== "apprentice" && !(full && p.category !== "minijob")) {
      if (p.category !== "minijob") notes.push(`Up to ${limit} € a month the job counts as a minijob.`);
      return { kind: "minijob", notes };
    }
    if (p.category === "student") {
      notes.push("Working students (Werkstudent, up to 20 hours a week in term time) only pay pension insurance through the job. Health insurance is paid separately (student rate).");
      return { kind: "student", notes };
    }
    if (p.category === "apprentice") {
      if (p.gross <= rates.socialInsurance.lowEarnerLimitMonthly) notes.push(`Apprentices earning up to ${rates.socialInsurance.lowEarnerLimitMonthly} € a month pay no social insurance: the employer pays it all.`);
      return { kind: "apprentice", notes };
    }
    if (full) {
      notes.push(`Full insurance contributions, because your regular pay is above ${upper} € a month.`);
      return { kind: "regular", notes };
    }
    if (p.gross <= upper) {
      notes.push(`Between ${rates.midijob.lowerMonthly} € and ${upper} € a month (midijob range) you pay reduced social insurance, but keep full cover.`);
      return { kind: "midi", notes };
    }
    if (p.gross * 12 > rates.socialInsurance.health.compulsoryLimitMonthly * 12) {
      notes.push("Above this pay you may choose private health insurance; this estimate assumes statutory insurance.");
    }
    return { kind: "regular", notes };
  }

  function calculate(input, rates) {
    if (!rates || !rates.incomeTax) throw new Error("Rates are missing. Load them with GermanPayroll.loadRates() first.");
    const p = normalise(input, rates);
    const without = (free) => (free ? Object.assign({}, p, { gross: r2(p.gross - free) }) : p);
    const insured = without(p.insuranceFree), taxed = without(p.taxFree);
    const { kind, notes } = applicableKind(insured, rates);
    const sv = socialInsurance(insured, rates, kind);

    let tax = { wageTax: 0, solidarity: 0, church: 0, churchRate: 0, taxableYearly: 0, provisionYearly: 0, allowancesYearly: 0 };
    if (kind === "minijob") notes.push(`Minijob pay is normally tax-free for you: the employer pays a ${rates.minijob.employerFlatTax * 100}% flat tax.`);
    else tax = wageTax(taxed, rates, sv, kind);
    if (p.taxClass === 6 && kind !== "minijob") notes.push("Tax class VI applies to a second job, so no tax-free allowance is used here.");
    if (p.taxClass === 2 && p.children === 0 && kind !== "minijob") notes.push("Tax class II needs a child who lives with you. Add your children, or use class I.");

    const insurance = r2(sv.pension + sv.unemployment + sv.health + sv.care);
    const taxes = r2(tax.wageTax + tax.solidarity + tax.church);
    const net = r2(p.gross - insurance - taxes);
    const monthly = {
      gross: r2(p.gross),
      wageTax: tax.wageTax, solidarity: tax.solidarity, church: tax.church, taxes,
      pension: sv.pension, unemployment: sv.unemployment, health: sv.health, care: sv.care, insurance,
      net,
      employerContributions: sv.employer,
      employerCost: r2(p.gross + sv.employer),
    };
    const yearly = {};
    Object.keys(monthly).forEach((k) => { yearly[k] = r2(monthly[k] * 12); });
    return {
      year: rates.year,
      input: p,
      appliedRules: kind,
      monthly, yearly,
      netRatio: p.gross ? r2(net / p.gross * 100) / 100 : 0,
      details: {
        insuranceBase: sv.base,
        totalInsuranceBase: sv.totalBase, // in the midijob range: what employee and employer pay on together
        employeeRates: sv.rates,
        churchRate: tax.churchRate,
        taxableIncomeYearly: tax.taxableYearly,
        provisionAllowanceYearly: tax.provisionYearly,
        allowancesYearly: tax.allowancesYearly,
      },
      notes,
      estimate: true,
    };
  }

  /* ---------------- public: net → gross ---------------- */
  function grossForNet(targetNet, input, rates) {
    let lo = 0, hi = Math.max(100, targetNet * 3);
    while (calculate(Object.assign({}, input, { gross: hi }), rates).monthly.net < targetNet && hi < 1e6) hi *= 2;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (calculate(Object.assign({}, input, { gross: mid }), rates).monthly.net < targetNet) lo = mid; else hi = mid;
    }
    // Rounding to the cent can leave the net a cent short: step up until it isn't.
    let gross = Math.ceil(hi * 100) / 100, r = calculate(Object.assign({}, input, { gross }), rates);
    for (let i = 0; i < 500 && r.monthly.net < targetNet; i++) {
      gross = r2(gross + 0.01);
      r = calculate(Object.assign({}, input, { gross }), rates);
    }
    return r;
  }

  /* ---------------- public: tax class finder ---------------- */
  // answers: { married, partnerWorks, yourShare (0–1 of the couple's pay), singleParent, secondJob }
  function findTaxClass(a) {
    a = a || {};
    if (a.secondJob) return { taxClass: 6, why: "A second job at the same time is taxed in class VI. Your main job keeps its own class." };
    if (a.married) {
      if (!a.partnerWorks) return { taxClass: 3, partnerClass: 5, why: "Married, and only you earn, so you pay the lowest wage tax." };
      const share = typeof a.yourShare === "number" ? a.yourShare : 0.5;
      if (share >= 0.6) return { taxClass: 3, partnerClass: 5, why: "You earn clearly more (about 60% or more of your combined pay), so this usually leaves you both the most each month." };
      if (share <= 0.4) return { taxClass: 5, partnerClass: 3, why: "Your partner earns clearly more, so they take the lower-tax class." };
      return { taxClass: 4, partnerClass: 4, why: "You both earn about the same. (IV with factor spreads the tax even more evenly.)" };
    }
    if (a.singleParent) return { taxClass: 2, why: "Single and raising a child who lives with you, so you get the single-parent relief." };
    return { taxClass: 1, why: "Single, separated or divorced, with no child living with you that you raise alone." };
  }

  /* ---------------- public: pay periods and paydays ----------------
     Every job can have its own pay period and payday, e.g. "16th to 15th, paid on the 20th"
     or "calendar month, paid on the 15th of the next month".
     schedule: { periodEnd: 0 (last day of the month) or 1–28, payDay: 0 (last day) or 1–31,
                 weekendEarlier: true (a payday on Sat/Sun moves to the Friday before) } */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const toDate = (v) => {
    if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    if (!m) throw new Error(`Not a date: "${v}". Use YYYY-MM-DD.`);
    return new Date(+m[1], +m[2] - 1, +m[3]);
  };
  const dayIn = (y, m, d) => {
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, d === 0 ? last : Math.min(d, last));
  };
  function normSchedule(s) {
    s = s || {};
    const pe = parseInt(s.periodEnd, 10), pd = parseInt(s.payDay, 10);
    return {
      periodEnd: pe >= 1 && pe <= 28 ? pe : 0,
      payDay: pd >= 1 && pd <= 31 ? pd : 0,
      weekendEarlier: s.weekendEarlier !== false,
    };
  }
  // The pay period that contains a date.
  // Easter Sunday (Gregorian calendar, anonymous algorithm).
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  // Public holidays in every German state (bank holidays for salary payments).
  // State-only holidays (e.g. Epiphany in Bavaria) aren't counted.
  function isPublicHoliday(d) {
    const y = d.getFullYear(), md = `${d.getMonth() + 1}-${d.getDate()}`;
    if (["1-1", "5-1", "10-3", "12-25", "12-26"].includes(md)) return true;
    const e = easter(y), off = Math.round((new Date(y, d.getMonth(), d.getDate()) - e) / 86400000);
    return [-2, 1, 39, 50].includes(off); // Good Friday, Easter Monday, Ascension, Whit Monday
  }

  function payPeriod(date, schedule) {
    const s = normSchedule(schedule), d = toDate(date);
    let end = dayIn(d.getFullYear(), d.getMonth(), s.periodEnd);
    if (end < d) end = dayIn(d.getFullYear(), d.getMonth() + 1, s.periodEnd);
    const prevEnd = dayIn(end.getFullYear(), end.getMonth() - 1, s.periodEnd);
    const start = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() + 1);
    let pay = dayIn(end.getFullYear(), end.getMonth(), s.payDay);
    if (pay < end) pay = dayIn(end.getFullYear(), end.getMonth() + 1, s.payDay);
    if (s.weekendEarlier) {
      // Banks don't pay out on weekends or nationwide public holidays: move to the working day before.
      while (pay.getDay() === 0 || pay.getDay() === 6 || isPublicHoliday(pay)) {
        pay = new Date(pay.getFullYear(), pay.getMonth(), pay.getDate() - 1);
      }
    }
    return { start: iso(start), end: iso(end), payday: iso(pay), taxYear: end.getFullYear() };
  }
  // Periods not paid yet on a date: earlier periods whose payday is still to come, then the current one.
  function openPayPeriods(date, schedule) {
    const today = iso(toDate(date));
    const current = payPeriod(today, schedule);
    const out = [Object.assign({ current: true }, current)];
    let p = current;
    for (let i = 0; i < 3; i++) {
      const before = toDate(p.start); before.setDate(before.getDate() - 1);
      p = payPeriod(before, schedule);
      if (p.payday >= today) out.unshift(Object.assign({ current: false }, p)); else break;
    }
    return out;
  }

  /* ---------------- public: rates loading (browser) ---------------- */
  // Finds the newest rates for the date, so apps update themselves when a new year's file is published.
  async function loadRates(opts) {
    opts = opts || {};
    const base = (opts.base || "").replace(/\/?$/, "/");
    const country = opts.country || "DE";
    const when = opts.year ? new Date(Number(opts.year), 6, 1) : opts.date ? toDate(opts.date) : new Date();
    const get = async (path) => {
      const res = await fetch(base + path, { cache: "no-cache" });
      if (!res.ok) throw new Error(`Couldn't load ${path} (HTTP ${res.status}).`);
      return res.json();
    };
    const index = await get("index.json");
    const c = index.countries[country];
    if (!c) throw new Error(`No rates for country ${country}.`);
    const years = Object.keys(c.years).map(Number).sort((x, y) => x - y);
    const wanted = when.getFullYear();
    const year = years.filter((y) => y <= wanted).pop() || years[0];
    const rates = await get(c.years[year]);
    rates.exactYear = year === wanted;
    rates.indexUpdated = index.updated;
    return rates;
  }

  return { VERSION, CATEGORIES, calculate, grossForNet, findTaxClass, loadRates, incomeTax: tariff, payPeriod, openPayPeriods };
});
