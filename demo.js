/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   The demo: open the app with ?demo to look around without an account. A made-up person with two jobs and a client.
   Everything lives in this tab's memory. Nothing is saved on the device or sent to the server. */
(function () {
  "use strict";
  if (!new URLSearchParams(location.search).has("demo")) return;
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const id = "de300000-0000-4000-8000-000000000000", now = new Date();
  const user = { id, email: "demo@verdiento.example" };
  const jobId = (n) => `de300000-0000-4000-8000-00000000000${n}`;
  const jobs = [
    { id: jobId(1), user_id: id, name: "Buchhandlung", rate: 17.2, color: 0, archived: false, sort: 0, pay_kind: "student", pay_period_end: 0, pay_day: 0, pay_main: true },
    { id: jobId(2), user_id: id, name: "Café Linden", rate: 14.6, color: 1, archived: false, sort: 1, pay_kind: "minijob", pay_period_end: 15, pay_day: 20, pay_main: false },
    { id: jobId(3), user_id: id, name: "Lernstudio Nord", rate: 32, color: 2, archived: false, sort: 2, pay_kind: "parttime", pay_period_end: 0, pay_day: 0, pay_main: false },
  ];
  // The same week every time, so the demo looks alike for everyone: Mon, Wed, Thu in the shop, some Saturdays in the café.
  const shifts = [];
  for (let back = 0; back < 200; back++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back), day = d.getDay(), week = Math.floor(back / 7);
    const push = (job, start, end, brk, note) => shifts.push({ id: `de300000-0000-4000-9000-${String(back * 10 + job).padStart(12, "0")}`, user_id: id, job_id: jobId(job), date: ymd(d), start_time: start, end_time: end, break_min: brk, rate: jobs[job - 1].rate, note });
    if (back && (day === 1 || day === 4)) push(1, "09:00", "15:30", 30, week % 5 === 2 && day === 1 ? "Inventur" : "");
    if (back && day === 3 && week % 5 !== 1 && week % 5 !== 4) push(1, "13:00", "18:00", 0, "");
    if (back && day === 2) push(3, "17:00", "19:00", 0, "");
    if (back && day === 6 && week % 4 !== 3) push(2, "10:00", "16:00", 0, "");
  }
  // Self-employed: last month's lessons are billed and paid, the newer ones are waiting to be billed.
  const plus = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
  const own = shifts.filter((s) => s.job_id === jobId(3)).reverse(), sent = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 24)), old = own.filter((s) => s.date < sent).slice(-3);
  const client = { type: "business", org: "Lernstudio Nord GmbH", vat: "DE000000000", reg: "", service: "Nachhilfe Mathematik", email: "rechnung@lernstudio.example", street: "Beispielweg 4", zip: "10115", city: "Berlin", term: 14, from: old.length ? old[0].date : sent };
  const me = { name: "Alex Beispiel", street: "Musterstraße 1", zip: "10115", city: "Berlin", taxNo: "00/000/00000", iban: "", small: true };
  const paid = { id: "de300000-0000-4000-a000-000000000001", jobId: jobId(3), name: client.org, me, client, no: `RE-${sent.slice(0, 4)}-001`, via: "mollie", status: "paid", date: sent, due: plus(sent, 14), paidAt: plus(sent, 6), from: old.length ? old[0].date : sent, to: old.length ? old[old.length - 1].date : sent,
    small: true, lines: old.map((s) => ({ text: `Nachhilfe Mathematik, ${s.date.split("-").reverse().join(".")}, 17:00–19:00 (2 Std. à 32,00 €)`, cents: 6400 })), net: old.length * 6400, vat: 0, total: old.length * 6400, shifts: old.map((s) => s.id) };
  const db = { jobs, shifts, settings: [{ user_id: id, name: "Alex", rate: 17.2, currency: "EUR", active_start: new Date(now - 95 * 60000).toISOString(), active_job_id: jobId(1) }] };
  const mem = new Map([
    [`punchcard.tax.${id}`, JSON.stringify({ german: true, state: "BE", age: 24, children: 0, mainJob: jobId(1), jobs: {}, paySynced: true })],
    [`punchcard.invoices.${id}`, JSON.stringify({ me, clients: { [jobId(3)]: client }, list: [paid], next: 2, pending: {} })],
    [`punchcard.goal.${id}`, JSON.stringify({ amount: 1600 })],
  ]);
  const no = { data: {}, error: { message: "This is the demo. Create your own account to use this.", status: 400 } };
  const pk = (t) => (t === "settings" ? "user_id" : "id"), copy = (x) => JSON.parse(JSON.stringify(x));
  let session = { user, aal: "aal1" };
  const auth = {
    getSession: async () => ({ data: { session } }),
    getUser: async () => ({ data: { user }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => { session = null; return { error: null }; },
    refreshSession: async () => ({ data: { session }, error: null }),
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }),
      listFactors: async () => ({ data: { all: [], totp: [], phone: [] }, error: null }),
      enroll: async () => no, challengeAndVerify: async () => no, unenroll: async () => no,
    },
  };
  ["signInWithPassword", "signUp", "resend", "resetPasswordForEmail", "verifyOtp", "updateUser"].forEach((f) => { auth[f] = async () => no; });
  const from = (t) => ({
    select: () => {
      let range = null;
      const run = async (one) => { const rows = copy(range ? db[t].slice(range[0], range[1] + 1) : db[t]); return { data: one ? rows[0] || null : rows, error: null }; };
      const q = { order: () => q, range: (a, b) => { range = [a, b]; return q; }, maybeSingle: () => run(true), then: (a, b) => run(false).then(a, b) };
      return q;
    },
    upsert: async (row) => { const i = db[t].findIndex((r) => r[pk(t)] === row[pk(t)]); if (i >= 0) Object.assign(db[t][i], row); else db[t].push(copy(row)); return { error: null }; },
    update: (row) => ({ eq: (c, v) => ({ select: async () => { const hit = db[t].filter((r) => r[c] === v); hit.forEach((r) => Object.assign(r, row)); return { data: copy(hit), error: null }; } }) }),
    delete: () => ({ eq: async (c, v) => { db[t] = db[t].filter((r) => r[c] !== v); return { error: null }; } }),
  });
  // Spending, a bank statement and two payslips. The pay matches the shifts above; the café forgot one Saturday.
  function money(pays) {
    const today = ymd(now), ago = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)), items = [], slips = []; let n = 0;
    const book = (date, cents, name, text, cat) => { if (date < today) items.push({ id: `demo-${++n}`, date, cents, name, text, cat, mark: `demo${n}:1`, src: "bank" }); };
    const cent = (x) => Math.round(x * 100), done = pays.filter((p) => p.payday < today && p.result).sort((a, b) => a.payday.localeCompare(b.payday)), latest = (id) => done.filter((p) => p.jobId === id).pop(), shop = latest(jobId(1)), cafe = latest(jobId(2));
    const less = cafe && cafe.shifts.length > 1 ? cafe.shifts[cafe.shifts.length - 1].pay : 0, gross = cafe ? Math.round((cafe.gross - less) * 100) / 100 : 0, pension = gross >= 175 ? Math.round(gross * 3.6) / 100 : cafe ? cafe.result.monthly.pension : 0;
    done.forEach((p) => book(p.payday, p === cafe ? cent(gross - pension) : cent(p.net), p.jobId === jobId(1) ? "Buchhandlung am Markt" : "Café Linden", `Lohn ${p.end.slice(5, 7)}/${p.end.slice(0, 4)}`, "wage"));
    const plan = [["REWE Markt", 2385, "food", 7, 2], ["Mensa", 465, "out", 3, 1], ["dm-drogerie markt", 1190, "food", 16, 4], ["Bäckerei Sommer", 380, "food", 5, 3], ["Kino am Park", 1150, "fun", 21, 9], ["Buchladen Uni", 2490, "study", 34, 12], ["Pizzeria Napoli", 1480, "out", 13, 6], ["ALDI Nord", 1874, "food", 11, 5]];
    plan.forEach(([name, cents, cat, every, first]) => { for (let d = first, i = 0; d < 85; d += every, i++) book(ago(d), -(cents + ((i * 137) % 400)), name, "Kartenzahlung", cat); });
    const fixed = [["WG-Zimmer Miete", 43000, "home", 1], ["Deutschlandticket", 6300, "travel", 1], ["Handyvertrag", 999, "deals", 5], ["Musik-Abo", 599, "deals", 28]].map(([name, cents, cat, day], i) => ({ id: `demo-f${i}`, name, cents, cat, day }));
    const later = (months, day) => ymd(new Date(now.getFullYear(), now.getMonth() + months, day)), en = !document.documentElement.lang.startsWith("de"), say = (g, e) => (en ? e : g);
    Object.assign(fixed[0], { kind: "rent" }); Object.assign(fixed[2], { kind: "consumer", end: later(2, 14), no: "4711-0815" }); Object.assign(fixed[3], { kind: "consumer" });
    for (let back = 0; back < 3; back++) fixed.forEach((f) => book(ymd(new Date(now.getFullYear(), now.getMonth() - back, f.day)), -f.cents, f.name, "Lastschrift", f.cat));
    const fig = (p, more) => ({ month: p.end.slice(0, 7), ...p.result.monthly, hours: Math.round(p.hours * 100) / 100, payout: p.net, ...more });
    if (shop) slips.push({ id: "demo-s1", jobId: shop.jobId, name: shop.name, at: today, state: "ok", fig: fig(shop, { taxClass: 1 }) });
    if (less) slips.push({ id: "demo-s2", jobId: cafe.jobId, name: cafe.name, at: today, state: "diff", fig: fig(cafe, { gross, pension, net: Math.round((gross - pension) * 100) / 100, payout: Math.round((gross - pension) * 100) / 100, hours: Math.round((cafe.hours - cafe.shifts[cafe.shifts.length - 1].hours) * 100) / 100 }) });
    const cover = { id: "demo-f4", name: "Haftpflichtversicherung", cents: 5490, cat: "deals", day: 15, every: 12, from: later(4, 1).slice(0, 7), kind: "insurance", end: later(4, 14) }; fixed.push(cover);
    items.sort((a, b) => a.date.localeCompare(b.date));
    const goals = [{ id: "demo-g1", name: say("Führerschein", "Driving licence"), target: 250000, by: later(9, 1), log: [[70, 30000], [40, 30000], [9, 25000]].map(([d, cents]) => ({ date: ago(d), cents })) }, { id: "demo-g2", name: say("Rücklage", "Emergency fund"), target: 100000, by: "", log: [{ date: ago(75), cents: 40000 }] }];
    const groups = [{ id: "demo-w1", name: say("WG", "Flat share"), people: ["", "Lena", "Tom"], items: [["demo-i1", say("Putzmittel", "Cleaning things"), 1860, 0, 12], ["demo-i2", say("Großeinkauf", "Big shop"), 6430, 0, 6], ["demo-i3", "Internet", 3499, 1, 4]].map(([id, what, cents, by, d]) => ({ id, what, cents, by, for: [0, 1, 2], date: ago(d) })), paid: [] }];
    return { book: { items, fixed, goals, groups, balance: { cents: 64210, date: ago(1), at: +now, src: "bank" }, accounts: [{ id: "demo-a1", name: say("Tagesgeld", "Savings"), kind: "save", cents: 125000, date: ago(9) }], me: { name: "Alex Beispiel", street: "Musterstraße 1", city: "10115 Berlin", iban: "DE89370400440532013000" }, tax: { [now.getFullYear()]: { km: 9, tools: 389, study: 640, moreGross: 9360, moreTax: 463, morePension: 870.48 } }, budget: 95000, imports: [{ at: today, from: ago(85), to: ago(1), kind: "CAMT", n: items.length }] }, slips, notices: [] };
  }
  window.PaydialDemo = {
    money,
    store: { get: (k) => (mem.has(k) ? JSON.parse(mem.get(k)) : null), set: (k, v) => { mem.set(k, JSON.stringify(v)); }, del: (k) => { mem.delete(k); } },
    client: () => ({ auth, from, rpc: async () => no, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} }),
  };
})();
