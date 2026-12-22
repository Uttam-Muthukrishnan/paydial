/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Picks the written answer that fits a question, or none, and puts the current figures into it.
   Used by the app's assistant and by the chat on the project website, so both always say the same. Works offline. */
(function (root) {
  "use strict";
  root.PaydialAnswers = function (locale) {
    const eur = (n) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
    const pct = (n) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(n);
    const values = (r) => { const s = r.socialInsurance; return {
      minijob: eur(r.minijob.limitMonthly), minijobPension: pct(r.minijob.employeePensionRate), minWage: eur(Math.round(r.minimumWage * 100) / 100),
      midijobMin: eur(r.midijob.lowerMonthly), midijobMax: eur(r.midijob.upperMonthly), basicAllowance: eur(r.incomeTax.basicAllowance),
      pensionHalf: pct(s.pension.rate / 2), unemploymentHalf: pct(s.unemployment.rate / 2), healthHalf: pct((s.health.rate + s.health.averageAdditionalRate) / 2), careHalf: pct(s.care.rate / 2), childless: pct(s.care.childlessSurcharge),
    }; };
    // "{minijob}" is this year's figure; "{next:… {minijob} …}" appears only if next year's is known and different.
    function fill(text, rates, later) {
      const now = values(rates), nxt = later && values(later);
      const put = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k === "year" ? rates.year : k === "nextYear" ? rates.year + 1 : v[k] === undefined ? m : v[k]));
      text = text.replace(/ ?\{next:((?:[^{}]|\{\w+\})*)\}/g, (m, s) => {
        const keys = (s.match(/\{(\w+)\}/g) || []).map((k) => k.slice(1, -1)).filter((k) => k !== "nextYear");
        return nxt && keys.some((k) => nxt[k] !== now[k]) ? " " + put(s, nxt) : "";
      });
      return put(text, now).trim();
    }
    const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9,.\s-]/g, " ").replace(/[.,-](?=\s|$)|(^|\s)[.,-]/g, " ");
    const STOP = new Set("the a an is are am i my me do does can may to of in on for at and or if how what when which much many long be with from have has get it that this der die das den dem ein eine einen einer ist sind bin ich mein meine meinen mir mich zu im am auf fur und oder wenn wie was wann welche welcher viel lange kann darf muss mit von habe hat bekomme es sein bei pro paydial wannetto verdiento you your who wo her will still noch need brauche ihr ihre sie please bitte mean means bedeutet so high hoch".split(" "));
    const words = (s) => norm(s).split(/\s+/).filter((w) => w && !STOP.has(w));
    const alike = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));
    // Everyday words that fit almost any question: they help to choose between answers but never decide alone.
    const WEAK = new Set("two zwei one three drei four vier six sechs job jobs work working arbeit arbeiten gearbeitet day days tag tage year jahr time zeit get pay money geld change more mehr new neu next no not nicht back employer arbeitgeber germany deutschland now 2 4 8 10 20 week woche month monat hours stunden hour".split(" "));
    const CONTEXT = new Set("minijob mini paid bezahlt".split(" ")); // "sick in a minijob" is about being sick
    function find(q, topics) {
      const qs = [...new Set(words(q))];
      if (!qs.length) return null;
      const sets = topics.map((t) => ({ t, key: [...new Set(words(t.words))], asks: [t.en.q, t.de.q, ...(t.also || [])].map((x) => [...new Set(words(x))]) }));
      const inKey = (s, w) => s.key.some((k) => alike(k, w)), inAsk = (s, w) => s.asks.some((l) => l.some((k) => alike(k, w)));
      // A word that fits few answers says more than one that fits many.
      const spread = new Map(qs.map((w) => [w, sets.filter((s) => inKey(s, w) || inAsk(s, w)).length]));
      const unknown = qs.filter((w) => !spread.get(w) && !WEAK.has(w) && !/^[\d.,]+$/.test(w)).length;
      const scored = sets.map((s) => {
        let score = 0, hits = 0, strong = 0;
        for (const w of qs) {
          const k = inKey(s, w), a = inAsk(s, w);
          if (!k && !a) continue;
          hits++; if (!WEAK.has(w)) strong++;
          score += (WEAK.has(w) ? .3 : CONTEXT.has(w) ? .4 : 1) * ((k ? 1 : .6) + (k && a ? .4 : 0) + 2 / spread.get(w));
        }
        // How much of the answer's own question was asked, in the language that fits better.
        const asked = Math.max(...s.asks.map((l) => l.filter((k) => qs.some((w) => alike(k, w))).length / l.length));
        score += 1.5 * asked;
        return { t: s.t, score, strong: strong || (asked === 1 && s.asks.some((l) => l.length > 1)), share: hits / Math.max(1, qs.filter((w) => inKey(s, w) || inAsk(s, w) || !(WEAK.has(w) || /^[\d.,]+$/.test(w))).length) };
      }).filter((s) => s.strong && s.share >= .5 && (s.strong === true || s.strong > unknown)).sort((a, b) => b.score - a.score);
      // Better no answer than the wrong one.
      if (!scored.length || scored[0].score < 1.6 || (scored[1] && scored[0].score - scored[1].score < .05)) return null;
      return scored[0].t;
    }
    return { norm, find, fill, eur, pct };
  };
})(typeof window !== "undefined" ? window : globalThis);
