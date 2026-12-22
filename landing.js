/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   The front page: a small take-home calculator and the current figures, both from the files the app itself uses.
   If they can't be loaded, the two sections stay hidden; signing in never depends on them. */
(function () {
  "use strict";
  const land = document.querySelector("#land"), G = window.GermanPayroll, R = window.PaydialRules;
  if (!land || !G || !R || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) || window.PaydialDemo) return;
  const $ = (s) => land.querySelector(s), set = (s, v) => { const e = $(s); if (e.textContent !== v) e.textContent = v; };
  const lang = window.PaydialI18n.lang, locale = window.PaydialI18n.locale;
  const eur0 = (n) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
  const eur2 = (n) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(n);
  const KINDS = { minijob: "Counts as a minijob", midi: "Reduced insurance (midijob)" };

  function calculator(rates) {
    const pay = $("#lcPay"), hours = $("#lcHours");
    pay.min = Math.ceil(rates.minimumWage * 10) / 10;
    if (Number(pay.value) < Number(pay.min)) pay.value = pay.min;
    const show = () => {
      const p = Number(pay.value), h = Number(hours.value), gross = Math.round(p * h * 13 / 3 * 100) / 100;
      const r = G.calculate({ category: "parttime", gross, taxClass: 1, state: "BE", age: 25, children: 0 }, rates), m = r.monthly;
      const hl = lang === "de" ? `${h} Std.` : `${h} h`;
      set("#lcPayV", eur2(p)); set("#lcHoursV", hl); set("#lcNet", eur0(m.net));
      pay.setAttribute("aria-valuetext", eur2(p)); hours.setAttribute("aria-valuetext", hl);
      set("#lcGross", eur0(m.gross)); set("#lcTax", eur0(m.taxes)); set("#lcIns", eur0(m.insurance));
      set("#lcKind", KINDS[r.appliedRules] || "Full social insurance");
      $("#lcBar").style.setProperty("--net", m.gross ? m.net / m.gross : 1);
    };
    pay.addEventListener("input", show); hours.addEventListener("input", show); show();
    set("#lcYear", String(rates.year));
    $("#landCalc").hidden = false;
  }

  function figures(book) {
    const body = $("#figBody"), years = [book.now, book.next].filter(Boolean);
    const rows = [
      ["Minimum wage per hour", (r) => R.eur(r.minimumWage)],
      ["Minijob limit per month", (r) => R.eur(r.minijob.limitMonthly)],
      ["Midijob up to, per month", (r) => R.eur(r.midijob.upperMonthly)],
      ["Pension insurance ceiling per month", (r) => R.eur(r.socialInsurance.pension.ceilingMonthly)],
      ["Health insurance ceiling per month", (r) => R.eur(r.socialInsurance.health.ceilingMonthly)],
      ["Care surcharge without children", (r) => R.pct(r.socialInsurance.care.childlessSurcharge)],
      ["Tax-free basic allowance per year", (r) => (r.status === "provisional" ? "Not decided yet" : R.eur(r.incomeTax.basicAllowance))],
    ];
    const cell = (tag, text, scope) => { const c = document.createElement(tag); c.textContent = text; if (scope) c.scope = scope; return c; };
    $("#figHead").append(cell("th", "Figure", "col"), ...years.map((r) => cell("th", String(r.year), "col")));
    rows.forEach(([name, f]) => { const tr = document.createElement("tr"); tr.append(cell("th", name, "row"), ...years.map((r) => cell("td", f(r)))); body.append(tr); });
    const links = new Map(years.flatMap((r) => r.sources).map((s) => [s.url, s.name])), src = $("#figSrc");
    links.forEach((name, url) => { const li = document.createElement("li"), a = document.createElement("a"); a.href = url; a.textContent = name; a.target = "_blank"; a.rel = "noopener noreferrer"; li.append(a); src.append(li); });
    const last = years.map((r) => r.updated).sort().pop();
    set("#figDate", new Date(last + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }));
    $("#landFigures").hidden = false;
  }
  R.load().then((book) => { calculator(book.now); figures(book); }).catch(() => {});
})();
