/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   The sums behind the money pages: payment messages, refunds, contracts, the forecast, shared bills, the yearly tax
   and the small calculators. Amounts are whole cents unless a name says otherwise. No page and no connection needed, so
   tests can run it, and the iPhone app uses the same file to understand a payment while Verdiento is closed. */
(function (root) {
  "use strict";
  const pad = (n) => String(n).padStart(2, "0"), at = (s) => new Date(s + "T12:00:00"), iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); }, gap = (a, b) => Math.round((at(b) - at(a)) / 86400000);
  const month = (s, n) => { const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1 + n, 1); return iso(d).slice(0, 7); }, lastDay = (m) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7), 0));
  /** The same day some months later, or the month's last day if it is shorter. */
  const addMonths = (s, n) => { const m = month(s, n), z = lastDay(m); return s.slice(8) > z.slice(8) ? z : `${m}-${s.slice(8)}`; };
  const words = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w.length > 2 && !/^(gmbh|kg|ohg|ag|co|mbh|sagt|danke|karte|online|shop|www|com|de|eu|filiale|berlin|the)$/.test(w) && !/^\d+$/.test(w));
  const add = (l, f) => l.reduce((a, x) => a + f(x), 0);

  /* ---------- a payment, as Apple Pay or a bank's message tells it ---------- */
  // "1.234,56 €", "€12.50", "EUR 3", "-12,50 EUR". The first amount with a currency counts; balances come later in a message.
  const MONEY = /(?:(€|EUR|\$|USD|£|GBP|CHF)\s*([-−–+]?\s*\d[\d.,'’ \u00a0]*))|(?:([-−–+]?\s*\d[\d.,'’\u00a0]*)\s*(€|EUR\b|euro\b|\$|USD\b|£|GBP\b|CHF\b))/i;
  const SIGNS = { "€": "EUR", euro: "EUR", eur: "EUR", $: "USD", usd: "USD", "£": "GBP", gbp: "GBP", chf: "CHF" };
  function amountIn(s) {
    const m = MONEY.exec(String(s || "")); if (!m) return null;
    const raw = (m[2] || m[3]).replace(/[\s\u00a0'’]/g, "").replace(/[.,]+$/, ""), num = raw.replace(/[-−–+]/g, ""), cut = Math.max(num.lastIndexOf(","), num.lastIndexOf(".")), tail = num.length - cut - 1;
    const n = cut < 0 || tail === 3 ? Number(num.replace(/[.,]/g, "")) : Number(num.slice(0, cut).replace(/[.,]/g, "") + "." + num.slice(cut + 1));
    if (!Number.isFinite(n) || n <= 0 || n > 1e7) return null;
    return { cents: Math.round(n * 100), minus: /[-−–]/.test(raw), currency: SIGNS[(m[1] || m[4]).toLowerCase()], end: m.index + m[0].length, start: m.index };
  }
  const NOT = /(abgelehnt|nicht (ausgeführt|möglich|erfolgreich)|fehlgeschlagen|storniert|declined|failed|refused|unsuccessful|rejected|\bTAN\b|freigabe|freigeben|bestätigen sie|code lautet|passcode|one-time|einmal(code|passwort)|approve|authori[sz]e|angebot|gutschein|rabatt|sichern sie sich|discount|voucher|offer)/i;
  const BACK = /(erstattung|erstattet|rückerstatt|rückzahlung|retoure|zurück (von|erhalten)|refund|reimburse|money back)/i;
  const IN = /(gutschrift|eingegangen|zahlungseingang|geldeingang|geld erhalten|erhalten von|(sie|du) ha(ben|st) .{0,40}erhalten|einzahlung|gehalt|lohn|received|incoming|paid you|sent you|credited|deposit|salary)/i;
  const PLACE = /(?:\b(?:bei|an|von|to|at|from|@)\s+)(?:der |dem |den |the )?([^\n.,;:!|]{2,60}?)(?=\s+(?:mit|am|um|über|in höhe|wurde|ist|hat|on|with|using|was|for|via|card|karte|ending|betrag|kontostand|neuer|verfügbar|bezahlt|gezahlt|erhalten|eingegangen|abgebucht|gutgeschrieben|has|ending)\b|\s*[.,;:!|\n]|\s*[-–(]|\s*$)/i;
  /** What a bank's message says: { cents (minus = spent), name, refund, currency }, or null if it isn't about money moving. */
  function readNotice(input) {
    const title = String((input && input.title) || "").trim(), body = String((input && (input.body ?? input.text)) || "").trim().slice(0, 500), all = `${title}\n${body}`;
    if (NOT.test(all)) return null;
    const a = amountIn(body) || amountIn(title); if (!a) return null;
    const refund = BACK.test(all), inn = refund || (IN.test(all) && !a.minus);
    const near = amountIn(body) ? body : title, rest = `${near.slice(0, a.start)} | ${near.slice(a.end)}`;
    const clean = (s) => s.replace(/\s+/g, " ").replace(/^(ihre[rm]?|deine[rm]?|your) .*$/i, "").replace(/["„“”*]/g, "").trim();
    let name = ""; for (const part of [near.slice(a.end), near.slice(0, a.start), rest]) { const m = PLACE.exec(part); if (m && !/\b(konto|account|karte|card|bank)\b/i.test(m[1])) { name = clean(m[1]); if (name) break; } }
    // Some banks put only the shop into the title: "REWE Markt" / "-12,50 €".
    if (!name && title && !amountIn(title) && !/(zahlung|payment|umsatz|konto|account|karte|card|bank|buchung|transaction|eingang|gutschrift|erstattung|refund|neu)/i.test(title)) name = clean(title);
    return { cents: inn ? a.cents : -a.cents, name: name.slice(0, 80), refund, currency: a.currency };
  }
  /** What Apple Pay hands over: an amount as text ("12,50 €") or number, and the shop. */
  function readTap({ amount, merchant }) {
    const s = String(amount ?? "").trim(), a = amountIn(s) || amountIn(s + " €"); if (!a) return null;
    return { cents: -a.cents, name: String(merchant || "").replace(/\s+/g, " ").trim().slice(0, 80), refund: false, currency: a.currency };
  }
  /** The same payment told twice (Apple Pay and the bank's app) counts once. */
  const twin = (items, p, now) => items.find((i) => i.src === "live" && i.cents === p.cents && i.via !== p.via && Math.abs(now - (i.made || 0)) < 10 * 60000 && (!i.name || !p.name || !i.twin)) || null;

  /** The purchase a refund belongs to: the same shop, at least as much, not older than half a year. */
  function refundOf(items, it) {
    if (it.cents <= 0) return null; const w = words(it.name); if (!w.length) return null;
    const already = (i) => add(items.filter((r) => r.of === i.id && r.id !== it.id), (r) => r.cents);
    return items.filter((i) => i.cents < 0 && i.cat !== "own" && i.date <= it.date && gap(i.date, it.date) < 185 && -i.cents - already(i) >= it.cents && words(i.name).some((x) => w.includes(x)))
      .sort((a, b) => (-a.cents === it.cents ? 0 : 1) - (-b.cents === it.cents ? 0 : 1) || b.date.localeCompare(a.date))[0] || null;
  }

  /* ---------- regular payments and contracts ---------- */
  /** The day a regular payment is due in a month, or null. `every` = 1, 3, 6 or 12 months, counted from `from`. */
  function dueIn(f, m) {
    const every = f.every || 1; if (every > 1) { const a = f.from || m, n = (+m.slice(0, 4) - +a.slice(0, 4)) * 12 + (+m.slice(5, 7) - +a.slice(5, 7)); if (n % every) return null; }
    const on = `${m}-${pad(Math.min(f.day, +lastDay(m).slice(8)))}`; return f.ends && on > f.ends ? null : on;
  }
  const perMonth = (f) => Math.round(f.cents / (f.every || 1));
  /** Until when a contract can be ended, and when it is over then. `kind`: consumer, rent, insurance.
      consumer: § 309 Nr. 9 BGB (contracts since March 2022); rent: § 573c (1) BGB; insurance: yearly, up to three months before. */
  function ending({ kind, end, notice }, today) {
    if (kind === "rent") { // by the third working day (Saturday counts), to the end of the month after next
      const third = (m) => { let n = 0, d = `${m}-01`; for (;;) { const x = at(d); if (x.getDay() !== 0 && !holiday(x)) n++; if (n === 3) return d; d = plus(d, 1); } };
      let m = today.slice(0, 7); if (today > third(m)) m = month(today, 1); return { by: third(m), ends: lastDay(month(m + "-01", 2)) };
    }
    const n = notice ?? (kind === "insurance" ? 3 : 1);
    if (kind === "insurance") { if (!end) return { by: null, ends: null }; let e = end; while (addMonths(e, -n) < today) e = addMonths(e, 12); return { by: addMonths(e, -n), ends: e }; }
    if (end && addMonths(end, -n) >= today) return { by: addMonths(end, -n), ends: end };
    const soon = addMonths(today, Math.min(1, n)); return { by: null, ends: end && end > soon ? end : soon }; // running on: a month at any time
  }
  // Holidays all over Germany, as far as they can be among the first days of a month.
  function holiday(d) {
    const k = `${d.getMonth() + 1}-${d.getDate()}`; if (["1-1", "5-1", "10-3", "12-25", "12-26"].includes(k)) return true;
    const y = d.getFullYear(), a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), e = new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1, 12);
    return [-2, 1, 39, 50].some((n) => iso(new Date(y, e.getMonth(), e.getDate() + n)) === iso(d));
  }

  /* ---------- the next weeks ---------- */
  /** The balance day by day. events: [{ date, cents }], daily: usual spending a day. */
  function forecast({ start, from, days, events, daily }) {
    const by = new Map(); events.forEach((e) => by.set(e.date, (by.get(e.date) || 0) + e.cents));
    const out = [{ date: from, cents: start }]; let c = start;
    for (let i = 1; i <= days; i++) { const d = plus(from, i); c += (by.get(d) || 0) - daily; out.push({ date: d, cents: Math.round(c) }); }
    const low = out.reduce((a, x) => (x.cents < a.cents ? x : a), out[0]), under = out.find((x) => x.cents < 0) || null;
    return { points: out, low, under, end: out[out.length - 1] };
  }

  /* ---------- saving up for something ---------- */
  function goal(g, today) {
    const saved = add(g.log, (x) => x.cents), rest = Math.max(0, g.target - saved), months = g.by ? Math.max(1, (+g.by.slice(0, 4) - +today.slice(0, 4)) * 12 + (+g.by.slice(5, 7) - +today.slice(5, 7)) + (g.by.slice(8) >= today.slice(8) ? 0 : -1)) : 0;
    return { saved, rest, months, each: rest && months ? Math.ceil(rest / months) : 0, done: rest === 0 };
  }

  /* ---------- shared bills ---------- */
  /** What everyone is owed (plus) or owes (minus). Odd cents go to the first ones, so nothing gets lost. */
  function shares(g) {
    const b = g.people.map(() => 0);
    g.items.forEach((i) => { const n = i.for.length; if (!n) return; b[i.by] += i.cents; const each = Math.floor(i.cents / n); let odd = i.cents - each * n; i.for.forEach((p) => { b[p] -= each + (odd-- > 0 ? 1 : 0); }); });
    (g.paid || []).forEach((p) => { b[p.from] += p.cents; b[p.to] -= p.cents; });
    return b;
  }
  /** The fewest transfers in practice: the biggest debt goes to the biggest claim first. */
  function settle(balance) {
    const b = [...balance], out = [];
    for (let i = 0; i < b.length * 2; i++) { const hi = b.indexOf(Math.max(...b)), lo = b.indexOf(Math.min(...b)), c = Math.min(b[hi], -b[lo]); if (!(c > 0)) break; b[hi] -= c; b[lo] += c; out.push({ from: lo, to: hi, cents: c }); }
    return out;
  }
  function ibanOk(v) {
    const s = String(v || "").replace(/\s/g, "").toUpperCase(); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) || (s.startsWith("DE") && s.length !== 22)) return false;
    let r = 0; for (const ch of s.slice(4) + s.slice(0, 4)) for (const d of /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55)) r = (r * 10 + +d) % 97; return r === 1;
  }
  /** The text inside a bank transfer QR code ("GiroCode", EPC069-12, version 002, UTF-8). */
  function giro({ name, iban, cents, text }) {
    const one = (s, n) => String(s || "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
    if (!ibanOk(iban) || !one(name, 70) || !(cents > 0 && cents < 1e11)) return null;
    return ["BCD", "002", "1", "SCT", "", one(name, 70), iban.replace(/\s/g, "").toUpperCase(), `EUR${(cents / 100).toFixed(2)}`, "", "", one(text, 140)].join("\n");
  }

  /* ---------- the year's income tax (euros, not cents) ---------- */
  const COMMUTE = (y, km) => (y >= 2026 ? km * .38 : Math.min(km, 20) * .3 + Math.max(0, km - 20) * .38); // § 9 (1) Nr. 4 EStG, from 2026 the same for every kilometre
  /** For one person taxed alone (Grundtarif). y: figures of the year; r: the year's rates; tariff: § 32a. */
  function yearTax(y, r, tariff) {
    const w = r.wageTax, r2 = (n) => Math.round(n * 100) / 100, pos = (n) => Math.max(0, Number(n) || 0);
    const way = r2(COMMUTE(r.year, Math.floor(pos(y.km))) * pos(y.days)), commute = y.car ? way : Math.min(4500, way), home = Math.min(1260, 6 * pos(y.home));
    const costs = r2(commute + home + pos(y.tools) + pos(y.work)), used = Math.max(w.employeeAllowance, costs);
    // Basic health cover counts in full, without the 4 % for sick pay (§ 10 (1) Nr. 3); the rest only below 1,900 euros.
    const basic = pos(y.health) * .96 + pos(y.care) + pos(y.ownHealth), rest = pos(y.health) * .04 + pos(y.unemployment), cover = Math.max(basic, Math.min(1900, basic + rest));
    const special = Math.max(w.specialExpensesAllowance, r2(pos(y.church) + Math.min(6000, pos(y.study)) + pos(y.gifts))), single = y.singleParent ? w.singleParentRelief : 0;
    const income = Math.max(0, pos(y.gross) - used), base = Math.max(0, Math.floor(income + pos(y.other) - pos(y.pension) - cover - special - single));
    const tax = tariff(base, r), s = r.solidarity, soli = tax <= s.threshold ? 0 : r2(Math.min(tax * s.rate, (tax - s.threshold) * s.phaseInRate)), church = y.churchRate ? Math.floor(tax * y.churchRate * 100) / 100 : 0;
    const paid = r2(pos(y.wageTax) + pos(y.solidarity) + pos(y.church)), due = r2(tax + soli + church);
    return { commute, home, costs, used, more: Math.max(0, r2(costs - w.employeeAllowance)), pension: r2(pos(y.pension)), cover: r2(cover), special, single, income: r2(income), base, tax, soli, churchTax: church, paid, due, back: r2(paid - due), allowance: w.employeeAllowance };
  }
  /** The last day for a tax return: by choice four years (§ 169 AO), if it is a duty the end of July. A weekend moves it to Monday (§ 108 AO). */
  function taxDay(year, must) { const d = at(must ? `${year + 1}-07-31` : `${year + 4}-12-31`); if (!must) return iso(d); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return iso(d); }

  /* ---------- small calculators (cents and percent) ---------- */
  function loan({ cents, rate, months }) {
    const i = rate / 1200, each = i ? (cents * i) / (1 - Math.pow(1 + i, -months)) : cents / months, whole = Math.round(each); return { each: whole, total: Math.round(each * months), interest: Math.round(each * months) - cents };
  }
  /** How long a loan takes with a given amount a month; null if it never ends. */
  function payoff({ cents, rate, each }) { const i = rate / 1200; if (each <= cents * i) return null; return i ? Math.ceil(-Math.log(1 - (cents * i) / each) / Math.log(1 + i)) : Math.ceil(cents / each); }
  function savings({ start, each, rate, years }) { const n = Math.round(years * 12), i = Math.pow(1 + rate / 100, 1 / 12) - 1, end = start * Math.pow(1 + i, n) + (i ? each * ((Math.pow(1 + i, n) - 1) / i) : each * n); return { end: Math.round(end), paid: start + each * n, interest: Math.round(end) - start - each * n }; }
  const vat = (cents, rate, from) => { const net = from === "net" ? cents : Math.round(cents / (1 + rate / 100)), gross = from === "net" ? Math.round(cents * (1 + rate / 100)) : cents; return { net, gross, tax: gross - net }; };

  root.PaydialCalc = { amountIn, readNotice, readTap, twin, refundOf, dueIn, perMonth, ending, forecast, goal, shares, settle, ibanOk, giro, yearTax, taxDay, loan, payoff, savings, vat, addMonths, plus, gap, month, lastDay, words };
})(typeof window === "undefined" ? globalThis : window);
