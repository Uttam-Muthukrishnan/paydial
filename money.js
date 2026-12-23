/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Money: what comes in, what goes out and what is left, live.
   1. Spending: typed in, or read from the bank's statement file (bank.js). Pay comes from the shifts, after tax.
   2. Payslips: read on this device (payslip.js), compared line by line with Verdiento's calculation, and explained.
   3. Reports for a month or a payslip, on the screen, on paper or as a PDF.
   4. Notices: every payment with what is left, pay that arrived, bills due, a budget nearly used up.
      Payments come in live from the iPhone app (Apple Pay and bank messages, see docs/PAYMENTS.md) or are typed in.
   5. Contracts, goals, shared bills, the forecast, the tax return and the calculators are in plan.js, the sums in calc.js.
   Everything here stays on this device, encrypted (vault.js). Nothing is sent, and no bank password is ever asked for.
   Texts are in both languages, so these panels are translate="no". */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const spend = $("#spend"), slipBox = $("#slips"), catBox = $("#cats"), dialog = $("#moneyDialog"), body = $("#moneyBody"), bell = $("#noticeBtn");
  if (!spend || !dialog || !window.PaydialVault) return;
  const V = window.PaydialVault, B = window.PaydialBank, C = window.PaydialCalc, P = window.PaydialSlip, DEMO = window.PaydialDemo, app = () => window.PaydialApp || {};
  const de = !!(window.PaydialI18n && window.PaydialI18n.lang === "de"), t = (g, e) => (de ? g : e), locale = de ? "de-DE" : "en-GB";
  const cur = () => (app().currency ? app().currency() : "EUR"), format = (c) => new Intl.NumberFormat(locale, { style: "currency", currency: cur() }), sym = () => format().formatToParts(0).find((p) => p.type === "currency").value;
  const eur = (c) => format().format((Math.round(c) || 0) / 100);
  const euro = (n) => eur(n * 100), cent = (n) => Math.round(n * 100), signed = (c) => (c > 0 ? "+" : c < 0 ? "−" : "") + eur(Math.abs(c));
  const pct = (n, d = 1) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: d }).format(n), num = (n, d = 2) => new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(n);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, at = (s) => new Date(s + "T12:00:00"), today = () => iso(new Date());
  const plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); }, gap = (a, b) => Math.round((at(b) - at(a)) / 86400000);
  const day = (s) => at(s).toLocaleDateString(locale, { day: "numeric", month: "short" }), long = (s) => at(s).toLocaleDateString(locale, { day: "numeric", month: "long" }), full = (s) => at(s).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
  const monthName = (m, year = true) => at(m + "-01").toLocaleDateString(locale, year ? { month: "long", year: "numeric" } : { month: "long" });
  const lastDay = (m) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7), 0)), otherMonth = (m, n) => iso(new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).slice(0, 7), thisMonth = () => today().slice(0, 7);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const add = (l, f) => l.reduce((a, x) => a + f(x), 0), same = (a, b) => a.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim() === b.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim(), keyOf = (s) => s.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();

  /* ---------- building blocks ---------- */
  function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k != null && k !== false && k !== "")); return e; }
  const set = (e, o) => Object.assign(e, o), note = (x) => el("p", "small-print", x), money = (c, tag = "b") => el(tag, "amount", eur(c));
  const btn = (text, cls, run) => { const b = el("button", cls === "link" ? "link" : "btn " + cls, text); b.type = "button"; b.addEventListener("click", run); return b; };
  function show(title, ...kids) {
    $("#moneyTitle").textContent = title; body.replaceChildren(...kids.filter(Boolean)); dialog.classList.toggle("wide", !!body.querySelector(".rep"));
    if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0;
  }
  function field(label, name, value, more = {}) {
    const i = more.options ? el("select") : el("input"); i.name = name;
    if (more.options) more.options.forEach(([v, text]) => i.add(new Option(text, v)));
    Object.entries(more).forEach(([k, v]) => { if (!["options", "hint", "wide"].includes(k)) i[k] = v; }); if (value != null) i.value = value;
    const l = el("label", more.wide ? "wide" : "", label, " ", i, more.hint && el("small", "", more.hint)); return l;
  }
  const amountField = (label, name, c, more = {}) => field(label, name, c == null ? "" : (c / 100).toFixed(2).replace(".", de ? "," : "."), { inputMode: "decimal", autocomplete: "off", maxLength: 14, ...more });
  const amountOf = (v) => { const c = B.cents(v); return c == null ? null : Math.abs(c); };
  function form(kids, save, onSave, ...more) {
    const err = set(el("p", "error"), { role: "alert" }), ok = set(el("button", "btn primary", save), { type: "submit" });
    const f = el("form", "inv-form", el("div", "inv-grid", ...kids), err, el("div", "sheet-actions", ...more, el("span", "spacer"), ok)); f.noValidate = true; err.setAttribute("role", "alert");
    f.addEventListener("submit", async (e) => { e.preventDefault(); err.textContent = ""; ok.disabled = true; try { await onSave(f.elements); } catch (x) { err.textContent = x.say || t("Das hat nicht geklappt. Bitte noch einmal versuchen.", "That didn't work. Please try again."); } ok.disabled = false; });
    return f;
  }
  const keepApart = () => { const i = set(el("input", "sr-only"), { type: "text", name: "username", value: "Verdiento Geld", autocomplete: "username", readOnly: true, tabIndex: -1 }); i.setAttribute("aria-hidden", "true"); return i; };
  const stop4 = (say) => { throw Object.assign(new Error(say), { say }); };
  const less = (n) => (n ? "−" : "") + euro(n || 0), whole = (n) => euro(n).replace(/[.,]00(?=\D*$)/, "");
  const soft = (word) => word.replace(/([a-zäöü]{4})(versicherung|zuschlag|verdienst)/, "$1\u00AD$2"); // where a long German word may break in a narrow table
  const table = (heads, rows, cls = "") => { // numbers stand at the right; wide tables scroll inside their own frame
    const row = (cells, tag) => el("tr", "", ...cells.map((c, i) => { const x = el(tag, i && heads[i] && heads[i].num ? "num" : ""); x.append(...[].concat(c == null ? "" : c)); if (tag === "th") x.scope = "col"; return x; }));
    const tb = el("table", cls, el("thead", "", row(heads.map((h) => h.text ?? h), "th")), el("tbody", "", ...rows.map((r) => { const x = row(r.cells || r, "td"); if (r.cls) x.className = r.cls; return x; })));
    const box = el("div", "rep-table", tb); box.tabIndex = 0; box.setAttribute("role", "group"); box.setAttribute("aria-label", heads.map((h) => h.text ?? h).filter(Boolean).join(", ")); return box;
  };
  const N = (text) => ({ text, num: true }), two = (a, b) => el("span", "two", a, el("small", "", b));

  const CATS = { home: ["Wohnen", "Home"], food: ["Lebensmittel und Drogerie", "Groceries"], out: ["Essen gehen", "Eating out"], travel: ["Mobilität", "Transport"], deals: ["Verträge und Abos", "Contracts and subscriptions"], health: ["Gesundheit", "Health"], study: ["Studium und Bildung", "Study and training"], shop: ["Einkäufe", "Shopping"], fun: ["Freizeit und Reisen", "Free time and travel"], cash: ["Bargeld", "Cash"], other: ["Sonstiges", "Other"], own: ["Eigene Umbuchung", "Between my own accounts"] };
  const INS = { wage: ["Lohn", "Pay"], income: ["Andere Einnahme", "Other income"], refund: ["Rückerstattung", "Refund"], own: CATS.own }, nameCat = (c) => { const x = CATS[c] || INS[c] || CATS.other; return t(x[0], x[1]); };
  const catOptions = (inn) => Object.keys(inn ? INS : CATS).map((k) => [k, nameCat(k)]);

  /* ---------- what is kept ---------- */
  const EMPTY = () => ({ items: [], fixed: [], budget: 0, limits: {}, rules: {}, gone: [], imports: [], balance: null, accounts: [], goals: [], groups: [], me: { name: "", iban: "" }, tax: {}, saved: "", tell: { pay: true, income: true, bills: true, budget: true, system: false, detail: false } });
  let box = null, who = "", state = "closed", book = EMPTY(), slips = [], notices = [], run = 0;
  const ready = () => state === "open" && !!who;
  async function load() {
    const [b, s, n] = await Promise.all(["book", "slips", "notices"].map((x) => box.read(x)));
    const e = EMPTY(); book = { ...e, ...(b || {}), tell: { ...e.tell, ...((b || {}).tell || {}) } }; slips = s || []; notices = n || [];
  }
  const failed = () => app().toast(t("Konnte nicht gespeichert werden. Ist der Speicher des Geräts voll?", "Couldn't be saved. Is this device's storage full?"));
  const saveBook = () => box.write("book", book).catch(failed), saveSlips = () => box.write("slips", slips).catch(failed), saveNotices = () => box.write("notices", notices).catch(failed);
  async function start() {
    const id = app().user ? app().user() : ""; if (!id) return;
    if (who === id && box) { render(); return; }
    stop(); who = id; const mine = ++run;
    const b = DEMO ? V.pretend(DEMO.money ? DEMO.money(await app().pays(otherMonth(thisMonth(), -2) + "-01", lastDay(thisMonth()))) : {}) : V.works ? V.box(app().ns, id, "money") : null;
    let s = "none"; try { if (b) s = await b.open(); } catch { s = "none"; }
    if (mine !== run) { if (b) b.close(); return; }
    box = b; state = s; if (s === "none") box = null;
    if (s === "open") try { await load(); } catch { state = "none"; }
    if (box) box.onchange(async (m) => { // changed in another window
      if (mine !== run) return;
      if (m.gone || m.rekeyed) { stop(); start(); return; }
      if (ready()) { await load().catch(() => {}); redraw(); }
    });
    redraw(); check(); inbox(); askLinked();
  }
  function stop() { run++; const q = who && app().plugin && app().plugin("PaymentInbox"); if (q) q.clear().catch(() => {}); if (box) box.close(); box = null; who = ""; state = "closed"; book = EMPTY(); slips = []; notices = []; sig = ""; parts = null; if (dialog.open) dialog.close(); spend.hidden = slipBox.hidden = catBox.hidden = bell.hidden = true; spend.replaceChildren(); slipBox.replaceChildren(); catBox.replaceChildren(); $("#money").hidden = true; if (window.PaydialPlan) window.PaydialPlan.stop(); }
  async function forget(id) { if (DEMO || !V.works) return; const b = V.box(app().ns, id, "money"); await b.destroy(); b.close(); }

  /* ---------- the calculation ---------- */
  // Pay that arrived on the account is recognised by its date, its amount and the sender's name.
  function arrivals(pays) {
    const used = new Set(), out = new Map();
    [...pays].sort((a, b) => a.payday.localeCompare(b.payday)).forEach((p) => {
      const words = keyOf(p.name).split(" ").filter((w) => w.length > 3);
      const best = book.items.filter((i) => i.cents > 0 && i.cat !== "own" && !used.has(i.id) && i.date >= plus(p.payday, -6) && i.date <= plus(p.payday, 10)).map((i) => {
        const off = Math.abs(i.cents - cent(p.net)) / Math.max(1, cent(p.net)), named = words.some((w) => `${i.name} ${i.text || ""}`.toLowerCase().includes(w));
        return { i, cost: off - (named ? .5 : 0) - (i.cat === "wage" ? .1 : 0), ok: named ? off < .6 : i.cat === "wage" && off < .25 };
      }).filter((x) => x.ok).sort((a, b) => a.cost - b.cost)[0];
      if (best) { used.add(best.i.id); out.set(p.jobId + p.start, best.i); }
    });
    return { used, out };
  }
  /** One month, in cents: pay (arrived or expected), other income, spending, regular payments still to come. */
  async function model(month) {
    const from = month + "-01", to = lastDay(month), now = today(), all = await app().pays(otherMonth(month, -1) + "-01", plus(to, 8)), { used, out } = arrivals(all);
    const seen = book.imports.reduce((a, x) => (x.to > a ? x.to : a), ""), since = book.imports.reduce((a, x) => (x.from < a ? x.from : a), "9");
    const pays = all.filter((p) => p.payday >= from && p.payday <= to).map((p) => { const got = out.get(p.jobId + p.start) || null, missing = !got && since <= p.payday && seen >= plus(p.payday, 3); return { ...p, got, missing, cents: got ? got.cents : cent(p.net), here: !!got || (p.payday < now && !missing) }; });
    const inv = window.PaydialInvoices, invoices = inv ? [...inv.paid(from, to).map((v) => ({ ...v, here: true })), ...(month >= thisMonth() ? inv.due().filter((v) => v.due >= from && v.due <= to).map((v) => ({ no: v.no, name: v.name, cents: cent(v.total), date: v.due, here: false })) : [])] : [];
    const mine = book.items.filter((i) => i.date >= from && i.date <= to && i.cat !== "own" && !used.has(i.id));
    // An invoice paid into the account is the same money as its booking.
    const taken = new Set(); invoices.forEach((v) => { const hit = mine.find((i) => i.cents === v.cents && !taken.has(i.id) && Math.abs(gap(i.date, v.date)) < 15); if (hit) { taken.add(hit.id); v.here = true; v.date = hit.date; } });
    const other = mine.filter((i) => i.cents > 0 && i.cat !== "refund" && !taken.has(i.id)), out2 = mine.filter((i) => i.cents < 0), paidOnce = new Set();
    const bills = month < thisMonth() ? [] : book.fixed.filter((f) => C.dueIn(f, month)).map((f) => {
      const on = C.dueIn(f, month), hit = out2.find((i) => !paidOnce.has(i.id) && Math.abs(-i.cents - f.cents) <= f.cents * .12 && (same(i.name, f.name) || (i.cat === f.cat && Math.abs(gap(i.date, on)) < 7)));
      if (hit) paidOnce.add(hit.id); return { ...f, on, hit, done: !!hit || on < now };
    }).sort((a, b) => a.on.localeCompare(b.on));
    const cats = {}; out2.forEach((i) => { cats[i.cat] = (cats[i.cat] || 0) - i.cents; }); bills.filter((b) => b.done && !b.hit).forEach((b) => { cats[b.cat] = (cats[b.cat] || 0) + b.cents; });
    // Things paid in cash came out of money already counted when it was withdrawn.
    if (cats.cash) { cats.cash -= Math.min(cats.cash, add(out2.filter((i) => i.cash), (i) => -i.cents)); if (!cats.cash) delete cats.cash; }
    // A refund takes back what was spent. If the purchase was in an earlier month, the rest counts as money coming in.
    mine.filter((i) => i.cents > 0 && i.cat === "refund").forEach((r) => { const o = book.items.find((i) => i.id === r.of), c = o ? o.cat : "", back = Math.min(r.cents, cats[c] || 0); if (back) { cats[c] -= back; if (!cats[c]) delete cats[c]; } if (r.cents > back) other.push({ ...r, cents: r.cents - back }); });
    const aside = add(book.goals, (g) => add(g.log.filter((x) => x.date >= from && x.date <= to), (x) => x.cents));
    const come = add(pays, (p) => p.cents) + add(invoices, (v) => v.cents) + add(other, (i) => i.cents), here = add(pays.filter((p) => p.here), (p) => p.cents) + add(invoices.filter((v) => v.here), (v) => v.cents) + add(other, (i) => i.cents);
    const spent = add(Object.values(cats), (c) => c), ahead = add(bills.filter((b) => !b.done), (b) => b.cents), days = month === thisMonth() ? gap(now, to) + 1 : 0;
    return { month, from, to, pays, invoices, other, items: out2, bills, cats, income: come, here, due: come - here, spent, ahead, aside, left: come - spent - ahead - aside, days, live: pays.some((p) => p.live) };
  }

  /** What is on the account now: the last known balance and everything after it. Null as long as none is known. */
  async function account() {
    const b = book.balance; if (!b) return null; const now = today(), all = await app().pays(plus(b.date, 1), now), { out } = arrivals(all), seen = book.imports.reduce((a, x) => (x.to > a ? x.to : a), "");
    const since = book.items.filter((i) => !i.cash && i.date <= now && (i.date > b.date || (i.date === b.date && (i.made || 0) > b.at) || (b.src === "bank" && !i.mark && i.date > plus(b.date, -5)))); // the last: paid, but not booked by the bank yet
    const pay = all.filter((p) => p.payday > b.date && p.payday < now && !out.has(p.jobId + p.start) && seen < plus(p.payday, 3)), bills = [];
    for (let m = b.date.slice(0, 7); m <= now.slice(0, 7); m = otherMonth(m, 1)) book.fixed.forEach((f) => { const on = C.dueIn(f, m); if (on && on > b.date && on < now && seen < on && !since.some((i) => Math.abs(-i.cents - f.cents) <= f.cents * .12 && (same(i.name, f.name) || (i.cat === f.cat && Math.abs(gap(i.date, on)) < 7)))) bills.push(f); });
    return { cents: b.cents + add(since, (i) => i.cents) + add(pay, (p) => cent(p.net)) - add(bills, (f) => f.cents), from: b, since: since.length, pay, bills, exact: !since.length && !pay.length && !bills.length };
  }

  /* ---------- payments as they happen ---------- */
  // From the phone (Apple Pay, the bank's own messages) or the demo. Told twice counts once; a refund finds its purchase.
  async function take(p, at = Date.now()) {
    if (!ready() || !p || !p.cents || Math.abs(p.cents) > 1e8 || (p.currency && p.currency !== cur())) return null;
    if (p.ref && (book.items.some((i) => i.ref === p.ref) || book.gone.includes(p.ref))) return null;
    const t2 = C.twin(book.items, p, at); if (t2) { t2.twin = true; if (!t2.name && p.name) { t2.name = p.name; t2.cat = guess(t2); saveBook(); redraw(); } return null; }
    const it = { id: uid(), date: iso(new Date(at)), cents: p.cents, name: String(p.name || "").slice(0, 80), text: "", made: at, src: "live", via: p.via || "" }; if (p.ref) it.ref = p.ref;
    const o = p.cents > 0 ? C.refundOf(book.items, it) : null; if (o) { it.cat = "refund"; it.of = o.id; } else it.cat = p.refund ? "refund" : guess(it);
    book.items.push(it); await saveBook(); await redraw(); const [m, acc] = await Promise.all([model(thisMonth()), account()]), who = it.name || nameCat(it.cat);
    const rest = acc ? t(`Noch etwa ${eur(acc.cents)} auf dem Konto.`, `About ${eur(acc.cents)} left in the account.`) : m.left < 0 ? t(`Diesen Monat fehlen ${eur(-m.left)}.`, `You're ${eur(-m.left)} short this month.`) : t(`Diesen Monat bleiben ${eur(m.left)}.`, `${eur(m.left)} left this month.`);
    const [title, text] = it.cat === "refund" ? [t(`${eur(it.cents)} zurück von ${who}`, `${eur(it.cents)} back from ${who}`), (o ? t(`Zum Einkauf vom ${long(o.date)}. `, `For your purchase on ${long(o.date)}. `) : "") + rest] : it.cents > 0 ? [t(`${eur(it.cents)} von ${who} eingegangen`, `${eur(it.cents)} arrived from ${who}`), rest] : [t(`${eur(-it.cents)} bei ${who}`, `${eur(-it.cents)} at ${who}`), rest];
    tell(it.cents > 0 && it.cat !== "refund" ? "income" : "pay", "live" + it.id, title, text, !!p.told); if (Date.now() - at < 60000) banner(title, text, () => entry(it)); return it;
  }
  // The notice slides in at the top while Verdiento is open.
  let gone = 0;
  function banner(title, text, open) {
    clearTimeout(gone); const b = el("button", "push", set(el("img"), { src: "icons/icon.svg", alt: "", width: 36, height: 36 }), el("span", "", el("b", "amount", title), el("span", "amount", text)));
    const shut = btn("×", "icon push-x", () => away()); shut.setAttribute("aria-label", t("Schließen", "Close")); b.type = "button"; const live = el("div", "push-live", b, shut); live.setAttribute("role", "status"); live.setAttribute("translate", "no"); const away = () => { live.classList.add("out"); setTimeout(() => live.remove(), 300); };
    document.querySelectorAll(".push-live").forEach((x) => x.remove()); b.addEventListener("click", () => { away(); open(); }); (dialog.open ? dialog : document.body).append(live); gone = setTimeout(away, 7000); app().buzz();
  }
  // Payments the iPhone app noted while Verdiento was closed.
  let fetching = false;
  async function inbox() {
    const q = app().plugin && app().plugin("PaymentInbox"); if (!q || !ready() || fetching) return; fetching = true;
    try { const { payments } = await q.peek(); for (const x of payments || []) { const p = x.via === "wallet" ? C.readTap(x) : C.readNotice(x); if (p) await take({ ...p, via: x.via, ref: x.id, told: true }, Number(x.at) || Date.now()); await q.done({ id: x.id }); } } catch { /* stays there for the next time */ }
    fetching = false;
  }
  // What the phone may say about the money left while Verdiento is closed: nothing, unless amounts in notifications are switched on.
  async function forPhone(m) {
    const q = app().plugin && app().plugin("PaymentInbox"); if (!q) return; const acc = await account(), on = book.tell.pay && book.tell.system && book.tell.detail && !box.hasPassword() && !document.body.classList.contains("hide-amounts");
    q.setLeft({ tell: book.tell.pay && book.tell.system, detail: on, cents: on ? (acc ? acc.cents : m.left) : 0, account: !!acc, lang: de ? "de" : "en", currency: cur() }).catch(() => {});
  }
  const DEMO_PAY = [{ cents: -1250, name: "REWE Markt" }, { cents: -3990, name: "Zalando" }, { cents: 3990, name: "Zalando", refund: true }, { cents: -480, name: "Mensa" }, { cents: 2500, name: "Lena Vogt" }]; let demoAt = 0;
  const demoPay = () => take({ ...DEMO_PAY[demoAt++ % DEMO_PAY.length], via: "demo" });
  // A shortcut on the iPhone can open Verdiento with #pay=12,50|REWE. Any website could do that too, so it is only entered after a tap.
  function fromLink() {
    const m = /^#pay=(.{1,200})$/.exec(location.hash); if (!m) return; history.replaceState(null, "", location.pathname + location.search); let s = m[1]; try { s = decodeURIComponent(s.replace(/\+/g, " ")); } catch { /* as it is */ }
    const [amount, ...shop] = s.split("|"), p = C.readTap({ amount, merchant: shop.join(" ") }); linked = p || null;
  }
  let linked = null; fromLink(); addEventListener("hashchange", () => { fromLink(); askLinked(); });
  function askLinked() {
    if (!linked || !ready()) return; const p = linked; linked = null;
    show(t("Zahlung eintragen?", "Add this payment?"), el("p", "", el("b", "amount", eur(-p.cents)), p.name ? t(` bei ${p.name}`, ` at ${p.name}`) : ""), note(t("Kam über einen Link oder Kurzbefehl. Tragen Sie nur ein, was Sie selbst bezahlt haben.", "This came from a link or shortcut. Only add what you paid yourself.")), el("div", "sheet-actions", btn(t("Nicht eintragen", "Don't add"), "ghost", () => dialog.close()), el("span", "spacer"), btn(t("Eintragen", "Add"), "primary", async () => { dialog.close(); await take({ ...p, via: "link" }); })));
  }
  function balanceEdit() {
    const b = book.balance, f = form([amountField(`${t("Kontostand jetzt", "Balance now")} (${sym()})`, "amount", null, { required: true, wide: true, hint: t("wie Ihre Bank ihn zeigt, bei Minus mit Minuszeichen", "as your bank shows it, with a minus sign if it's overdrawn") })], t("Speichern", "Save"), async (x) => {
      const c = B.cents(x.amount.value); if (c == null || Math.abs(c) > 1e10) stop4(t("Geben Sie Ihren Kontostand ein, zum Beispiel 850,00.", "Enter your balance, for example 850.00.")); book.balance = { cents: c, date: today(), at: Date.now(), src: "hand" }; await saveBook(); dialog.close(); redraw();
    }, b && btn(t("Nicht mehr anzeigen", "Stop showing it"), "ghost", async () => { book.balance = null; await saveBook(); dialog.close(); redraw(); }));
    show(t("Kontostand", "Account balance"), note(t("Verdiento rechnet ab diesem Stand weiter: jede Zahlung, jeder Lohn und jede feste Zahlung zählt mit. Ein eingelesener Kontoauszug stellt den Stand wieder genau, wenn die Bank ihn in die Datei schreibt.", "Verdiento counts on from this balance: every payment, pay and regular payment is included. Reading a bank statement makes it exact again, if your bank writes the balance into the file.")), f);
  }

  /* ---------- the panels ---------- */
  let sig = "", drawing = 0, parts = null;
  const redraw = () => { sig = ""; return render(); };
  async function render() {
    if (state === "closed" || !app().pays) return;
    $("#money").hidden = false; spend.hidden = false; slipBox.hidden = false; bell.hidden = !ready();
    if (!ready()) { closedPanels(); if (window.PaydialPlan) window.PaydialPlan.stop(); return; }
    const mine = ++drawing, m = await model(thisMonth()); if (mine !== drawing || !ready()) return;
    const s = JSON.stringify([m.month, today(), m.income, m.here, m.spent, m.ahead, m.aside, m.live, book.budget, book.limits, book.balance, book.accounts, book.goals, book.groups, book.fixed, book.tax, book.saved, book.items.slice(-1), book.items.length, slips.map((x) => [x.id, x.state, x.fig.net]), notices.filter((n) => !n.read).length, box.hasPassword(), box.hasPasskey()]);
    if (s === sig) return; sig = s;
    if (!parts) build();
    drawSpend(m); drawSlips(); drawCats(m); drawBell(); watch(m); forPhone(m); account().then((a) => { if (parts && ready()) drawAccount(a); }); if (window.PaydialPlan) window.PaydialPlan.draw(m);
  }
  function drawAccount(a) {
    parts.acc.replaceChildren(a ? btn(t(`Auf dem Konto ${a.exact ? "" : "etwa "}${eur(a.cents)}`, `${a.exact ? "" : "About "}${eur(a.cents)} in the account`), "link amount", balanceEdit) : btn(t("Kontostand eintragen", "Enter your account balance"), "link", balanceEdit),
      a ? el("small", "", a.exact ? t(`Stand ${long(a.from.date)}`, `as of ${long(a.from.date)}`) : t(`gerechnet ab ${long(a.from.date)}`, `counted on from ${long(a.from.date)}`)) : el("small", "", t("dann sehen Sie nach jeder Zahlung, was übrig ist", "then you see what's left after every payment")));
  }
  function closedPanels() {
    if (sig === "shut " + state) return; sig = "shut " + state; parts = null; catBox.hidden = true;
    const head = (g, e, id) => el("div", "log-head", set(el("h3", "", t(g, e)), { id }));
    if (state === "none") {
      spend.replaceChildren(head("Ausgaben", "Spending", "spendTitle"), note(t("Dieser Browser kann nichts verschlüsselt auf dem Gerät ablegen (zum Beispiel im privaten Fenster). Ausgaben, Kontoauszüge und Abrechnungen bleiben deshalb aus.", "This browser can't keep anything encrypted on the device (in a private window, for example), so spending, statements and payslips stay off."))); slipBox.hidden = true; return;
    }
    // Every wrong try after the third one has to wait longer, also after a reload: 5 seconds, 10, 20 … up to five minutes.
    const TRIES = "punchcard.money.tries", tries = () => app().store.get(TRIES) || { n: 0, until: 0 };
    const f = form([keepApart(), field(t("Passwort für Ihre Gelddaten", "Password for your money data"), "pass", "", { type: "password", autocomplete: "current-password", wide: true })], t("Öffnen", "Open"), async (x) => {
      const w = Math.ceil((tries().until - Date.now()) / 1000); if (w > 0) stop4(t(`Zu viele Versuche. Bitte warten Sie noch ${w} Sekunden.`, `Too many tries. Please wait another ${w} seconds.`));
      if (await box.unlock(x.pass.value)) app().store.del(TRIES); else { const n = tries().n + 1; app().store.set(TRIES, { n, until: n < 3 ? 0 : Date.now() + Math.min(300, 5 * 2 ** (n - 3)) * 1000 }); await new Promise((r) => setTimeout(r, 600)); stop4(t("Das Passwort stimmt nicht.", "That password isn't right.")); }
      await opened();
    });
    const quick = box.hasPasskey() && btn(t("Mit Fingerabdruck, Gesicht oder PIN öffnen", "Open with fingerprint, face or PIN"), "primary", async (e) => { e.target.disabled = true; try { await box.unlockPasskey(); await opened(); } catch { e.target.disabled = false; app().toast(t("Das hat nicht geklappt. Nehmen Sie Ihr Passwort.", "That didn't work. Use your password.")); } });
    spend.replaceChildren(head("Ausgaben und Abrechnungen", "Spending and payslips", "spendTitle"), note(t("Mit Ihrem Passwort verschlüsselt.", "Encrypted with your password.")), ...(quick ? [quick] : []), f, btn(t("Passwort vergessen", "Forgot the password"), "link", () => wipe(t("Ohne das Passwort kann niemand diese Daten öffnen, auch Verdiento nicht. Alles löschen und neu anfangen?", "Without the password nobody can open this data, Verdiento included. Delete all of it and start again?")))); slipBox.hidden = true;
  }
  async function opened() { state = "open"; await load(); touched = Date.now(); redraw(); check(); inbox(); askLinked(); }
  function build() {
    parts = {}; const p = parts, line = (cls, g, e) => { const dd = el("dd", "amount"); return [el("dt", cls, t(g, e)), dd]; };
    p.title = set(el("h3"), { id: "spendTitle" }); p.left = el("b", "left amount"); p.say = el("p", "left-say"); p.bar = el("div", "left-bar", el("i", "s"), el("i", "a"), el("i", "l")); p.bar.setAttribute("aria-hidden", "true");
    const rows = [line("in", "Schon da", "Arrived"), line("due", "Kommt noch", "Still to come"), line("spent", "Ausgegeben", "Spent"), line("ahead", "Feste Zahlungen, die noch kommen", "Regular payments still to come"), line("aside", "Für Ziele zurückgelegt", "Put aside for goals")]; [p.here, p.due, p.spent, p.ahead, p.aside] = rows.map((r) => r[1]); p.asideName = rows[4][0]; p.acc = el("p", "acc-line");
    p.list = el("ol", "spend-list"); p.more = el("p", "spend-more"); p.budget = el("div", "spend-budget");
    const amount = set(amountField(`${t("Betrag", "Amount")} (${sym()})`, "amount", null, { placeholder: de ? "0,00" : "0.00" }), {}), what = field(t("Wofür?", "What for?"), "name", "", { maxLength: 60, autocomplete: "off", placeholder: t("zum Beispiel Bäcker", "for example bakery") });
    const quick = el("form", "spend-quick", amount, what, set(el("button", "btn primary", t("Eintragen", "Add")), { type: "submit" })), err = el("p", "error"); err.setAttribute("role", "alert"); quick.noValidate = true;
    quick.addEventListener("submit", (e) => {
      e.preventDefault(); const c = amountOf(quick.elements.amount.value), name = quick.elements.name.value.trim(); err.textContent = "";
      if (!c || c > 1e8) { err.textContent = t("Geben Sie einen Betrag ein, zum Beispiel 12,50.", "Enter an amount, for example 12.50."); quick.elements.amount.focus(); return; }
      const it = { id: uid(), date: today(), cents: -c, name, text: "", made: Date.now() }; it.cat = guess(it); book.items.push(it); quick.reset(); saveBook(); redraw(); app().buzz();
      app().toast(t(`${eur(c)} eingetragen: ${nameCat(it.cat)}.`, `${eur(c)} added: ${nameCat(it.cat)}.`), { label: t("Ändern", "Change"), run: () => entry(it) });
    });
    spend.replaceChildren(el("div", "log-head", p.title, btn(t("Monatsbericht", "Month's report"), "ghost small", () => report(thisMonth()))), p.left, p.say, p.acc, p.bar, el("dl", "left-rows", ...rows.flat()), p.budget, quick, err, p.list, p.more,
      el("div", "btn-row", btn(t("Kontoauszug einlesen", "Read a bank statement"), "ghost", importStart), btn(t("Feste Zahlungen", "Regular payments"), "ghost", fixedView), btn(t("Budget", "Budget"), "ghost", budgetView), btn(t("Schutz", "Protection"), "ghost", protect), DEMO ? btn(t("Zahlung simulieren", "Simulate a payment"), "ghost", demoPay) : btn(t("Zahlungen automatisch", "Automatic payments"), "ghost", autoView)));
    p.slips = el("ol", "inv-list"); p.slipNote = note("");
    slipBox.replaceChildren(el("div", "log-head", set(el("h3", "", t("Gehaltsabrechnung prüfen", "Check a payslip")), { id: "slipsTitle" })), p.slipNote, p.slips, el("div", "btn-row", picker(t("Abrechnung hochladen (PDF)", "Upload a payslip (PDF)"), ".pdf,application/pdf", "primary", readSlip), btn(t("Von Hand eingeben", "Type it in"), "ghost", () => slipForm({}))));
  }
  function picker(text, accept, cls, run) {
    const i = set(el("input", "sr-only"), { type: "file", accept }), l = el("label", `btn ${cls} pick`, text, i);
    i.addEventListener("change", async () => { const f = i.files[0]; i.value = ""; if (f) await run(f); }); return l;
  }
  function drawSpend(m) {
    const p = parts; p.title.textContent = t(`Geld im ${monthName(m.month, false)}`, `Money in ${monthName(m.month, false)}`);
    p.left.textContent = eur(m.left); p.left.classList.toggle("under", m.left < 0);
    const each = m.days > 0 && m.left > 0 ? t(` Das sind ${eur(Math.floor(m.left / m.days))} am Tag, noch ${m.days} ${m.days === 1 ? "Tag" : "Tage"}.`, ` That's ${eur(Math.floor(m.left / m.days))} a day for ${m.days} more day${m.days === 1 ? "" : "s"}.`) : "";
    p.say.replaceChildren(m.left < 0 ? t(`mehr verplant, als bis ${long(m.to)} hereinkommt.`, `more than comes in by ${long(m.to)}.`) : t(`bleiben Ihnen bis ${long(m.to)}.`, `left for you until ${long(m.to)}.`), el("span", "amount", each), m.live ? t(" Steigt gerade, während Sie arbeiten.", " Rising right now, while you work.") : "");
    const whole = Math.max(1, m.income, m.spent + m.ahead); [["s", m.spent], ["a", m.ahead + Math.max(0, m.aside)], ["l", Math.max(0, m.left)]].forEach(([c, v]) => $("." + c, p.bar).style.setProperty("flex-grow", (v / whole).toFixed(4)));
    p.here.textContent = eur(m.here); p.due.textContent = eur(m.due); p.spent.textContent = eur(m.spent); p.ahead.textContent = eur(m.ahead); p.aside.textContent = eur(m.aside); p.aside.hidden = p.asideName.hidden = !m.aside;
    p.budget.replaceChildren(); if (book.budget) { const used = m.spent + m.ahead, bar = el("div", "goal-bar" + (used > book.budget ? " over" : ""), el("i")); bar.setAttribute("aria-hidden", "true"); $("i", bar).style.transform = `scaleX(${Math.min(1, used / book.budget)})`; p.budget.append(bar, note(used > book.budget ? t(`${eur(used - book.budget)} über Ihrem Budget von ${eur(book.budget)}`, `${eur(used - book.budget)} over your budget of ${eur(book.budget)}`) : t(`${pct(used / book.budget, 0)} von ${eur(book.budget)} Budget`, `${pct(used / book.budget, 0)} of your ${eur(book.budget)} budget`))); }
    const last = [...book.items].filter((i) => i.date <= today()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5); p.list.replaceChildren(...last.map(itemRow));
    p.more.replaceChildren(...(book.items.length > 5 ? [btn(t(`Alle ${book.items.length} Buchungen`, `All ${book.items.length} entries`), "link", () => allItems(""))] : !book.items.length ? [note(t("Tragen Sie eine Ausgabe ein oder lesen Sie einen Kontoauszug ein. Dann sehen Sie jederzeit, was übrig ist.", "Add something you spent, or read a bank statement. Then you always see what's left."))] : []));
  }
  function itemRow(i) {
    const b = el("button", "inv-row", el("span", "inv-no", el("b", "", i.name || nameCat(i.cat)), el("small", "", `${day(i.date)}, ${nameCat(i.cat)}`)), el("span", ""), el("b", "amount" + (i.cents > 0 ? " plus" : ""), signed(i.cents))); b.type = "button"; b.addEventListener("click", () => entry(i)); return el("li", "", b);
  }
  const STATES = { ok: () => t("stimmt überein", "matches"), diff: () => t("weicht ab", "differs"), sums: () => t("nur Summen geprüft", "sums checked only") };
  function drawSlips() {
    parts.slipNote.textContent = slips.length ? "" : t("Laden Sie Ihre Abrechnung hoch. Verdiento rechnet nach, erklärt jede Zeile und zeigt, ob Stunden oder Abzüge fehlen. Die Datei verlässt Ihr Gerät nicht.", "Upload your payslip. Verdiento works it out again, explains every line and shows whether hours or deductions don't fit. The file never leaves your device.");
    parts.slips.replaceChildren(...[...slips].sort((a, b) => b.fig.month.localeCompare(a.fig.month)).slice(0, 6).map((s) => { const b = el("button", "inv-row", el("span", "inv-no", el("b", "", s.name), el("small", "", monthName(s.fig.month))), el("span", "inv-state" + (s.state === "diff" ? " overdue" : s.state === "ok" ? " paid" : ""), STATES[s.state]()), money(cent(s.fig.net))); b.type = "button"; b.addEventListener("click", () => slipReport(s)); return el("li", "", b); }));
  }

  // Where the money goes: the same scale for every bar, and a tap shows the entries behind it.
  function drawCats(m) {
    const l = Object.entries(m.cats).sort((a, b) => b[1] - a[1]), top = l.length ? l[0][1] : 1; catBox.hidden = !l.length; if (!l.length) { catBox.replaceChildren(); return; }
    catBox.replaceChildren(el("div", "log-head", set(el("h3", "", t("Wohin das Geld geht", "Where the money goes")), { id: "catsTitle" })), el("ol", "cat-list", ...l.slice(0, 7).map(([c, v]) => { const bar = el("i"), max = book.limits[c], b = el("button", max && v > max ? "over" : "", el("span", "", nameCat(c), max ? el("small", "", v > max ? t(`${eur(v - max)} über ${eur(max)}`, `${eur(v - max)} over ${eur(max)}`) : t(`noch ${eur(max - v)} von ${eur(max)}`, `${eur(max - v)} left of ${eur(max)}`)) : ""), money(v), bar); bar.style.setProperty("width", `${Math.max(1.5, (v / top) * 100).toFixed(1)}%`); b.type = "button"; b.addEventListener("click", () => allItems(c, m.month)); return el("li", "", b); })));
  }

  /* ---------- entries ---------- */
  function guess(it) {
    const own = book.rules[keyOf(it.name)]; if (own && (it.cents > 0 ? INS : CATS)[own]) return own;
    const k = B.kindOf(it); if (it.cents > 0 && k !== "wage" && k !== "own") { const o = C.refundOf(book.items, it); if (o) { it.of = o.id; return "refund"; } }
    if (k !== "income" || !app().work) return k;
    const s = `${it.name} ${it.text || ""}`.toLowerCase(); return app().work().jobs.some((j) => keyOf(j.name).split(" ").some((w) => w.length > 3 && s.includes(w))) ? "wage" : k;
  }
  function entry(i) {
    const inn = i.cents > 0, fresh = !book.items.some((x) => x.id === i.id), kind = field(t("Art", "Kind"), "kind", inn ? "in" : "out", { options: [["out", t("Ausgabe", "Spending")], ["in", t("Einnahme", "Income")]] }), cat = field(t("Kategorie", "Category"), "cat", i.cat, { options: catOptions(inn) }), was = i.of && book.items.find((o) => o.id === i.of), cash = el("label", "check wide", set(el("input"), { type: "checkbox", name: "cash", checked: !!i.cash }), el("span", "", t("Bar bezahlt oder erhalten, nicht über das Konto", "In cash, not through the account")));
    $("select", kind).addEventListener("change", (e) => { const s = $("select", cat), k = e.target.value === "in"; s.textContent = ""; catOptions(k).forEach(([v, x]) => s.add(new Option(x, v))); s.value = k ? "income" : "other"; });
    show(fresh ? t("Neue Buchung", "New entry") : t("Buchung", "Entry"), i.text && note(i.text), was && note(t(`Gehört zum Einkauf bei ${was.name} vom ${long(was.date)}, ${eur(-was.cents)}.`, `Belongs to your purchase at ${was.name} on ${long(was.date)}, ${eur(-was.cents)}.`)), form([amountField(`${t("Betrag", "Amount")} (${sym()})`, "amount", Math.abs(i.cents) || null, { required: true }), field(t("Name", "Name"), "name", i.name, { maxLength: 80 }), kind, cat, field(t("Datum", "Date"), "date", i.date, { type: "date", max: today() }), !i.mark && cash].filter(Boolean), t("Speichern", "Save"), async (x) => {
      const c = amountOf(x.amount.value); if (!c || c > 1e8) stop4(t("Geben Sie einen Betrag ein, zum Beispiel 12,50.", "Enter an amount, for example 12.50.")); if (!B.day(x.date.value)) stop4(t("Wählen Sie ein Datum.", "Choose a date."));
      const n = { ...i, cents: x.kind.value === "in" ? c : -c, name: x.name.value.trim(), date: x.date.value, cat: x.cat.value }, k = keyOf(n.name); if (!i.mark) { n.cash = x.cash.checked; n.made = n.made || Date.now(); } if (n.cat !== "refund") delete n.of; else if (!n.of) { const o = C.refundOf(book.items, n); if (o) n.of = o.id; }
      // A corrected category counts for the same shop from now on, and for its earlier bookings.
      if (k && n.cat !== i.cat && n.cat !== "refund") { book.rules[k] = n.cat; book.items.forEach((o) => { if (o.id !== i.id && keyOf(o.name) === k && o.cat === i.cat && (o.cents > 0) === (n.cents > 0)) o.cat = n.cat; }); }
      const w = book.items.findIndex((o) => o.id === i.id); if (w < 0) book.items.push(n); else book.items[w] = n; await saveBook(); dialog.close(); redraw();
    }, !fresh && btn(t("Löschen", "Delete"), "danger", async () => { book.items = book.items.filter((o) => o.id !== i.id); if (i.mark || i.ref) book.gone.push(i.mark || i.ref); await saveBook(); dialog.close(); redraw(); app().toast(t("Buchung gelöscht.", "Entry deleted."), { label: t("Rückgängig", "Undo"), run: () => { book.items.push(i); book.gone = book.gone.filter((m) => m !== i.mark && m !== i.ref); saveBook(); redraw(); } }); })));
  }
  function allItems(cat, month = "") {
    const hold = el("div"), months = [...new Set(book.items.map((i) => i.date.slice(0, 7)))].sort().reverse();
    const pick = field(t("Monat", "Month"), "m", month, { options: [["", t("Alle Monate", "All months")], ...months.map((m) => [m, monthName(m)])] }), kind = field(t("Kategorie", "Category"), "c", cat, { options: [["", t("Alle", "All")], ...[...new Set(book.items.map((i) => i.cat))].map((c) => [c, nameCat(c)])] });
    const find = field(t("Suchen", "Search"), "q", "", { type: "search", autocomplete: "off", maxLength: 40, placeholder: t("Name, Zweck oder Betrag", "name, purpose or amount") }), hit = (i) => { const q = $("input", find).value.trim().toLowerCase(); return !q || `${i.name} ${i.text || ""}`.toLowerCase().includes(q) || (Math.abs(i.cents) / 100).toFixed(2).replace(".", de ? "," : ".").startsWith(q); };
    const list = () => book.items.filter((i) => hit(i) && (!$("select", pick).value || i.date.startsWith($("select", pick).value)) && (!$("select", kind).value || i.cat === $("select", kind).value)).sort((a, b) => b.date.localeCompare(a.date));
    let shown = 60; const draw = () => { const l = list(); hold.replaceChildren(l.length > 1 && note(t(`${l.length} Buchungen, zusammen ${signed(add(l, (i) => i.cents))}`, `${l.length} entries, ${signed(add(l, (i) => i.cents))} together`)) || "", el("ol", "spend-list", ...l.slice(0, shown).map(itemRow)), l.length > shown ? btn(t("Mehr zeigen", "Show more"), "ghost", () => { shown += 200; draw(); }) : l.length ? "" : note(t("Hier ist nichts.", "Nothing here."))); };
    [pick, kind].forEach((f) => $("select", f).addEventListener("change", () => { shown = 60; draw(); })); $("input", find).addEventListener("input", () => { shown = 60; draw(); }); draw();
    show(t("Alle Buchungen", "All entries"), el("div", "inv-grid", pick, kind, set(find, { className: "wide" })), hold, el("div", "btn-row", btn(t("Neue Buchung", "New entry"), "ghost", () => entry({ id: uid(), date: today(), cents: 0, name: "", text: "", cat: "other" })), btn(t("Als Tabelle sichern (CSV)", "Save as a table (CSV)"), "ghost", () => saveCsv(list()))));
  }
  function saveCsv(list) {
    const c = app().csvCell, rows = [[t("Datum", "Date"), t("Name", "Name"), t("Zweck", "Purpose"), t("Kategorie", "Category"), `${t("Betrag", "Amount")} (${cur()})`], ...list.map((i) => [i.date, i.name, i.text || "", nameCat(i.cat), null, i.cents])];
    // Amounts are numbers and mustn't get the mark that stops formulas, or a minus would turn them into text.
    app().deliver(`verdiento-${t("buchungen", "entries")}-${today()}.csv`, "\ufeff" + rows.map((r) => r.map((x, n) => (n === 5 ? `"${(r[5] / 100).toFixed(2).replace(".", de ? "," : ".")}"` : x === null ? null : c(x))).filter((x) => x !== null).join(de ? ";" : ",")).join("\r\n") + "\r\n", "text/csv");
  }

  /* ---------- the bank statement ---------- */
  const WHY = {
    big: ["Die Datei ist größer als 10 MB. Wählen Sie einen kürzeren Zeitraum.", "The file is over 10 MB. Choose a shorter period."], pdf: ["Das ist ein PDF. Laden Sie bei Ihrer Bank dieselben Umsätze als CSV, CAMT oder MT940 herunter.", "That's a PDF. Download the same bookings from your bank as CSV, CAMT or MT940."],
    columns: ["In dieser Datei fehlen die Spalten für Datum und Betrag. Nehmen Sie den Export der Kontoumsätze, nicht den einer Übersicht.", "This file has no columns for date and amount. Use the export of the account's bookings, not of an overview."], empty: ["In dieser Datei stehen keine Buchungen.", "There are no bookings in this file."], unknown: ["Dieses Format kennt Verdiento nicht. Es funktionieren CSV, CAMT (XML, auch gezippt) und MT940.", "Verdiento doesn't know this format. CSV, CAMT (XML, also zipped) and MT940 work."],
  };
  function importStart() {
    const err = el("p", "error"); err.setAttribute("role", "alert");
    show(t("Kontoauszug einlesen", "Read a bank statement"), el("ol", "steps", el("li", "", t("Melden Sie sich wie gewohnt bei Ihrer Bank an, im Browser oder in deren App.", "Sign in at your bank as usual, in the browser or its app.")), el("li", "", t("Öffnen Sie die Umsätze und wählen Sie „Exportieren“ oder „Herunterladen“: CSV, CAMT oder MT940.", "Open your bookings and choose “Export” or “Download”: CSV, CAMT or MT940.")), el("li", "", t("Wählen Sie die Datei hier aus. Was Verdiento schon kennt, wird nicht doppelt gezählt.", "Choose the file here. What Verdiento already knows isn't counted twice."))),
      err, el("div", "btn-row", picker(t("Datei auswählen", "Choose the file"), ".csv,.xml,.zip,.sta,.mt940,.txt,.940", "primary", async (f) => { err.textContent = ""; try { importLook(await B.read(await bytes(f))); } catch (e) { const w = WHY[e.code] || WHY.unknown; err.textContent = t(w[0], w[1]); } })),
      note(t("Funktioniert mit jeder Bank, die Umsätze exportiert. Die Datei wird nur auf diesem Gerät gelesen. Verdiento fragt nie nach Ihrem Bank-Passwort oder einer TAN.", "Works with every bank that lets you export bookings. The file is read on this device only. Verdiento never asks for your bank password or a TAN.")));
  }
  const bytes = async (f) => { if (f.size > 10 * 1024 * 1024) throw Object.assign(new Error("big"), { code: "big" }); return new Uint8Array(await f.arrayBuffer()); };
  function importLook(got) {
    const now = today(), foreign = got.items.filter((i) => i.currency !== cur()).length, all = got.items.filter((i) => i.currency === cur() && i.date <= now), fresh = B.fresh(all, [...book.items.map((i) => i.mark).filter(Boolean), ...book.gone]).map((i) => ({ id: uid(), date: i.date, cents: i.cents, name: i.name, text: i.text, mark: i.mark, src: "bank", cat: "" }));
    fresh.forEach((i) => { i.cat = guess(i); });
    if (!all.length) { show(t("Kontoauszug einlesen", "Read a bank statement"), note(foreign ? t("Alle Buchungen in dieser Datei sind in einer anderen Währung als in Ihren Einstellungen.", "All bookings in this file are in another currency than the one in your settings.") : t(WHY.empty[0], WHY.empty[1])), btn(t("Andere Datei", "Another file"), "ghost", importStart)); return; }
    const dates = all.map((i) => i.date).sort(), from = dates[0], to = dates[dates.length - 1], more = [];
    if (all.length - fresh.length) more.push(t(`${all.length - fresh.length} kennt Verdiento schon.`, `Verdiento already knows ${all.length - fresh.length}.`)); if (foreign) more.push(t(`${foreign} in anderer Währung bleiben weg.`, `${foreign} in another currency are left out.`)); if (got.skipped) more.push(t(`${got.skipped} noch nicht gebucht oder unvollständig.`, `${got.skipped} not booked yet or incomplete.`));
    const inn = fresh.filter((i) => i.cents > 0 && i.cat !== "own"), out = fresh.filter((i) => i.cents < 0 && i.cat !== "own");
    show(t("Das steht im Auszug", "What the statement says"), el("p", "", t(`${fresh.length} neue Buchungen vom ${long(from)} bis ${long(to)}. `, `${fresh.length} new bookings from ${long(from)} to ${long(to)}. `), more.join(" ")), el("dl", "left-rows", ...(got.balance ? [el("dt", "", t(`Kontostand am ${long(got.balance.date)}`, `Balance on ${long(got.balance.date)}`)), money(got.balance.cents, "dd")] : []), el("dt", "", t("Einnahmen", "Income")), money(add(inn, (i) => i.cents), "dd"), el("dt", "", t("Ausgaben", "Spending")), money(-add(out, (i) => i.cents), "dd")),
      el("ol", "spend-list plain", ...fresh.slice(-200).reverse().slice(0, 8).map((i) => el("li", "", el("div", "inv-row", el("span", "inv-no", el("b", "", i.name || nameCat(i.cat)), el("small", "", `${day(i.date)}, ${nameCat(i.cat)}`)), el("span", ""), el("b", "amount" + (i.cents > 0 ? " plus" : ""), signed(i.cents)))))), fresh.length > 8 && note(t(`und ${fresh.length - 8} weitere`, `and ${fresh.length - 8} more`)),
      el("div", "sheet-actions", btn(t("Andere Datei", "Another file"), "ghost", importStart), el("span", "spacer"), btn(fresh.length ? t("Übernehmen", "Take them over") : t("Fertig", "Done"), "primary", async (e) => { e.target.disabled = true; await importTake(fresh, from, to, got.kind, got.balance); })));
  }
  async function importTake(fresh, from, to, kind, balance) {
    // Typed in by hand first, now on the statement as well: one entry, with the bank's date.
    let merged = 0; const hand = new Set();
    fresh.forEach((i) => { const h = book.items.find((o) => !o.mark && !o.cash && !hand.has(o.id) && o.cents === i.cents && gap(o.date, i.date) >= -1 && gap(o.date, i.date) <= 5); if (h) { hand.add(h.id); merged++; if (h.name) { i.text = [i.name, i.text].filter(Boolean).join(", ").slice(0, 140); i.name = h.name; } i.cat = h.cat; if (h.of) i.of = h.of; book.items.forEach((o) => { if (o.of === h.id) o.of = i.id; }); } });
    book.items = book.items.filter((o) => !hand.has(o.id)).concat(fresh).sort((a, b) => a.date.localeCompare(b.date)); book.imports = [...book.imports, { at: today(), from, to, kind, n: fresh.length }].slice(-40); if (balance && (!book.balance || balance.date >= book.balance.date)) book.balance = { cents: balance.cents, date: balance.date, at: Date.now(), src: "bank" }; await saveBook();
    // Noted when the card was used, but never booked: usually a payment that was declined.
    const ghosts = book.items.filter((o) => o.src === "live" && !o.mark && !o.cash && o.date >= from && o.date <= plus(to, -4)), drop = el("ul", "inv-pick"); ghosts.forEach((o) => drop.append(el("li", "", el("label", "", set(el("input"), { type: "checkbox", value: o.id }), el("span", "", o.name || nameCat(o.cat), el("small", "", ` ${day(o.date)}`)), money(Math.abs(o.cents))))));
    const pays = await app().pays(plus(from, -10), plus(to, 6)), { out } = arrivals(pays), rows = [], since = plus(today(), -14);
    pays.forEach((p) => {
      const g = out.get(p.jobId + p.start); if (!g || !fresh.some((i) => i.id === g.id)) return; const off = g.cents - cent(p.net), ok = Math.abs(off) <= Math.max(200, cent(p.net) * .02);
      rows.push([p.name, day(g.date), money(g.cents, "span"), ok ? t("wie berechnet", "as calculated") : el("span", "", signed(off), t(" zur Berechnung", " to the calculation"))]);
      if (g.date >= since) tell("income", "pay" + p.jobId + p.start, t(`Lohn von ${p.name} ist da`, `Pay from ${p.name} has arrived`), ok ? t(`${eur(g.cents)}, wie berechnet.`, `${eur(g.cents)}, as calculated.`) : t(`${eur(g.cents)}, berechnet waren ${euro(p.net)}. Prüfen Sie die Abrechnung.`, `${eur(g.cents)}, calculated were ${euro(p.net)}. Check the payslip.`));
      if (g.cat !== "wage") { g.cat = "wage"; saveBook(); }
    });
    const waged = new Set([...out.values()].map((g) => g.id)); fresh.filter((i) => i.cents > 0 && i.cat !== "own" && !waged.has(i.id) && i.date >= since).slice(-5).forEach((i) => tell("income", "in" + i.mark, t("Geld eingegangen", "Money has arrived"), t(`${eur(i.cents)} von ${i.name || "unbekannt"} am ${long(i.date)}.`, `${eur(i.cents)} from ${i.name || "unknown"} on ${long(i.date)}.`)));
    const bills = B.regular(book.items, today()).filter((r) => !book.fixed.some((f) => same(f.name, r.name) || (f.cat === r.cat && Math.abs(f.cents - r.cents) <= f.cents * .12))), picks = el("ul", "inv-pick");
    bills.forEach((r, n) => { const c = set(el("input"), { type: "checkbox", checked: true, value: n }); picks.append(el("li", "", el("label", "", c, el("span", "", r.name, el("small", "", r.every ? ` ${often(r.every)}` : t(` um den ${r.day}.`, ` around day ${r.day}`))), money(r.cents)))); });
    redraw();
    show(t("Übernommen", "Taken over"), el("p", "", t(`${fresh.length} Buchungen sind da.`, `${fresh.length} bookings are in.`) + (merged ? t(` ${merged} hatten Sie schon von Hand eingetragen; sie zählen einmal.`, ` You had typed in ${merged} already; they count once.`) : "")),
      rows.length && el("section", "rep-part", el("h4", "", t("Ihr Lohn", "Your pay")), table([t("Job", "Job"), t("Eingang", "Arrived"), N(t("Betrag", "Amount")), t("Vergleich", "Comparison")], rows)),
      ghosts.length && el("section", "rep-part", el("h4", "", t("Nicht im Auszug", "Not on the statement")), note(t("Diese Zahlungen hat Verdiento beim Bezahlen notiert, Ihre Bank hat sie aber nicht gebucht. Wurden sie abgelehnt? Dann haken Sie sie zum Löschen an.", "Verdiento noted these payments when you paid, but your bank didn't book them. Were they declined? Then tick them to delete them.")), drop),
      bills.length && el("section", "rep-part", el("h4", "", bills.every((r) => !r.every) ? t("Kommt jeden Monat wieder", "Comes back every month") : t("Kommt regelmäßig wieder", "Comes back regularly")), note(t("Als feste Zahlung vorgemerkt, wird der Betrag schon vor der Abbuchung vom verfügbaren Geld abgezogen.", "As a regular payment, the amount is taken off your available money before it's collected.")), picks),
      el("div", "sheet-actions", el("span", "spacer"), btn(t("Fertig", "Done"), "primary", async () => { const bad = new Set([...drop.querySelectorAll("input:checked")].map((c) => c.value)); if (bad.size) { book.items = book.items.filter((o) => !bad.has(o.id)); await saveBook(); redraw(); } const on = [...picks.querySelectorAll("input:checked")].map((c) => bills[+c.value]); if (on.length) { book.fixed.push(...on.map((r) => ({ id: uid(), ...r }))); await saveBook(); redraw(); app().remind(); } dialog.close(); })));
  }

  /* ---------- regular payments and the budget ---------- */
  const often = (n) => (n === 12 ? t("einmal im Jahr", "once a year") : n === 6 ? t("alle sechs Monate", "every six months") : n === 3 ? t("alle drei Monate", "every three months") : t("jeden Monat", "every month"));
  function fixedView() {
    const list = el("ol", "spend-list", ...[...book.fixed].sort((a, b) => a.day - b.day).map((f) => { const b = el("button", "inv-row", el("span", "inv-no", el("b", "", f.name), el("small", "", (f.every || 1) > 1 ? `${often(f.every)}, ${nameCat(f.cat)}` : t(`am ${f.day}. des Monats, ${nameCat(f.cat)}`, `on day ${f.day} of the month, ${nameCat(f.cat)}`))), el("span", ""), money(f.cents)); b.type = "button"; b.addEventListener("click", () => fixedEdit(f)); return el("li", "", b); }));
    show(t("Feste Zahlungen", "Regular payments"), note(t("Miete, Handy, Fahrkarte: Was jeden Monat abgeht, wird schon vorher vom verfügbaren Geld abgezogen.", "Rent, phone, travel pass: what goes out every month is taken off your available money in advance.")), book.fixed.length ? list : "", book.fixed.length > 1 && el("dl", "left-rows", el("dt", "", t("Zusammen im Monat", "Together a month")), money(add(book.fixed.filter((f) => !f.ends || f.ends >= today()), C.perMonth), "dd")), el("div", "btn-row", btn(t("Zahlung hinzufügen", "Add a payment"), "primary", () => fixedEdit(null))));
  }
  function fixedEdit(f, back = fixedView) {
    const every = field(t("Wie oft?", "How often?"), "every", f ? f.every || 1 : 1, { options: [1, 3, 6, 12].map((n) => [n, often(n)]) }), from = field(t("Nächste Zahlung im", "Next payment in"), "from", "", { options: Array.from({ length: 12 }, (_, i) => otherMonth(thisMonth(), i)).map((m) => [m, monthName(m)]) }), months = $("select", from);
    if (f && (f.every || 1) > 1) months.value = [...months.options].map((o) => o.value).find((m) => C.dueIn({ ...f, ends: "" }, m)) || thisMonth(); from.hidden = $("select", every).value === "1"; $("select", every).addEventListener("change", (e) => { from.hidden = e.target.value === "1"; });
    show(f ? t("Feste Zahlung ändern", "Edit regular payment") : t("Neue feste Zahlung", "New regular payment"), form([field(t("Name", "Name"), "name", f && f.name, { maxLength: 60, required: true, placeholder: t("zum Beispiel Miete", "for example rent") }), amountField(`${t("Betrag", "Amount")} (${sym()})`, "amount", f && f.cents, { hint: t("je Zahlung", "each time") }), every, from, field(t("Tag im Monat", "Day of the month"), "day", f ? f.day : 1, { type: "number", min: 1, max: 31, inputMode: "numeric" }), field(t("Kategorie", "Category"), "cat", f ? f.cat : "home", { options: catOptions(false).filter(([k]) => k !== "own") })], t("Speichern", "Save"), async (x) => {
      const c = amountOf(x.amount.value), d = Number(x.day.value), name = x.name.value.trim(); if (!name) stop4(t("Geben Sie einen Namen ein.", "Enter a name.")); if (!c || c > 1e8) stop4(t("Geben Sie einen Betrag ein.", "Enter an amount.")); if (!(Number.isInteger(d) && d >= 1 && d <= 31)) stop4(t("Der Tag liegt zwischen 1 und 31.", "The day is between 1 and 31."));
      const n = { ...(f || { id: uid() }), name, cents: c, day: d, cat: x.cat.value, every: Number(x.every.value), from: x.from.value }; if (n.every === 1) { delete n.every; delete n.from; } book.fixed = book.fixed.filter((o) => o.id !== n.id).concat(n); await saveBook(); redraw(); app().remind(); back(n);
    }, f && btn(t("Löschen", "Delete"), "danger", async () => { book.fixed = book.fixed.filter((o) => o.id !== f.id); await saveBook(); redraw(); app().remind(); back(null); })));
  }
  function budgetView() {
    const each = el("details", "budget-each wide", el("summary", "", t("Grenzen für einzelne Kategorien", "Limits for single categories")), el("div", "inv-grid", ...catOptions(false).filter(([k]) => k !== "own").map(([k, name]) => amountField(`${name} (${sym()})`, "c_" + k, book.limits[k] || null)))); each.open = Object.keys(book.limits).length > 0;
    show(t("Budget für den Monat", "Budget for the month"), form([amountField(`${t("So viel möchten Sie höchstens ausgeben", "The most you want to spend")} (${sym()})`, "amount", book.budget || null, { wide: true, hint: t("Verdiento meldet sich bei 80 % und wenn es aufgebraucht ist.", "Verdiento tells you at 80% and when it's used up.") }), each], t("Speichern", "Save"), async (x) => {
      const limits = {}; Object.keys(CATS).forEach((k) => { const v = x["c_" + k]; if (!v || !v.value.trim()) return; const c = amountOf(v.value); if (!c || c > 1e8) { v.focus(); stop4(t(`Geben Sie für „${nameCat(k)}“ einen Betrag ein.`, `Enter an amount for “${nameCat(k)}”.`)); } limits[k] = c; });
      const c = amountOf(x.amount.value); if ((!c && !Object.keys(limits).length) || c > 1e8) stop4(t("Geben Sie einen Betrag ein.", "Enter an amount.")); book.budget = c || 0; book.limits = limits; await saveBook(); dialog.close(); redraw(); }, (book.budget || each.open) && btn(t("Ohne Budget", "No budget"), "ghost", async () => { book.budget = 0; book.limits = {}; await saveBook(); dialog.close(); redraw(); })));
  }

  /* ---------- the payslip ---------- */
  const LINE = { wageTax: ["Lohnsteuer", "Wage tax"], solidarity: ["Solidaritätszuschlag", "Solidarity surcharge"], church: ["Kirchensteuer", "Church tax"], health: ["Krankenversicherung", "Health insurance"], care: ["Pflegeversicherung", "Care insurance"], pension: ["Rentenversicherung", "Pension insurance"], unemployment: ["Arbeitslosenversicherung", "Unemployment insurance"], net: ["Nettoverdienst", "Net pay"], gross: ["Bruttoverdienst", "Gross pay"] }, nameLine = (k) => t(LINE[k][0], LINE[k][1]);
  const KIND = { parttime: ["Angestellte Beschäftigung", "Employee"], employee: ["Angestellte Beschäftigung", "Employee"], minijob: ["Minijob", "Minijob"], student: ["Werkstudent", "Working student"], apprentice: ["Ausbildung", "Apprenticeship"] }, ROMAN = ["I", "II", "III", "IV", "V", "VI"];
  const LAW = { wageTax: ["§ 39b EStG", "estg/__39b"], solidarity: ["§ 3 SolzG", "solzg_1995/__3"], church: ["§ 51a EStG", "estg/__51a"], health: ["§ 249 SGB V", "sgb_5/__249"], care: ["§ 55 SGB XI", "sgb_11/__55"], pension: ["§ 168 SGB VI", "sgb_6/__168"], unemployment: ["§ 346 SGB III", "sgb_3/__346"] };
  const lawLink = (k) => { const a = el("a", "", LAW[k][0]); a.href = `https://www.gesetze-im-internet.de/${LAW[k][1]}.html`; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
  const READ = { big: WHY.big, notpdf: ["Das ist kein PDF. Laden Sie die Abrechnung als PDF herunter oder geben Sie die Zahlen von Hand ein.", "That isn't a PDF. Download the payslip as a PDF or type in the numbers."], locked: ["Dieses PDF ist mit einem Passwort geschützt. Öffnen Sie es, speichern Sie eine Kopie ohne Passwort, oder geben Sie die Zahlen von Hand ein.", "This PDF is protected with a password. Open it and save a copy without one, or type in the numbers."], picture: ["Dieses PDF ist ein Foto oder Scan ohne lesbaren Text. Bitte geben Sie die Zahlen von Hand ein.", "This PDF is a photo or scan without readable text. Please type in the numbers."], unreadable: ["Verdiento kann dieses PDF nicht lesen. Bitte geben Sie die Zahlen von Hand ein.", "Verdiento can't read this PDF. Please type in the numbers."] };
  async function readSlip(f) {
    let fig = {}, say = ""; app().toast(t("Abrechnung wird gelesen …", "Reading the payslip …"));
    try { fig = P.find(await P.text(await bytes(f))); if (!(fig.gross > 0)) say = t("In diesem PDF waren keine Beträge zu erkennen. Bitte geben Sie die Zahlen von Hand ein.", "No amounts could be recognised in this PDF. Please type in the numbers."); } catch (e) { const w = READ[e.code] || READ.unreadable; say = t(w[0], w[1]); }
    slipForm(fig, say, true);
  }
  // Which job? Its name is usually somewhere on the payslip. Otherwise the one whose pay comes closest.
  function whichJob(fig, jobs) { const w = (fig.words || "").toLowerCase(), named = jobs.find((j) => keyOf(j.name).split(" ").some((x) => x.length > 3 && w.includes(x))); return (named || jobs[0] || {}).id; }
  function slipForm(fig, say = "", fromFile = false) {
    const jobs = app().work().jobs.filter((j) => !(window.PaydialInvoices && window.PaydialInvoices.isClient(j.id))); if (!jobs.length) { show(t("Gehaltsabrechnung prüfen", "Check a payslip"), note(t("Legen Sie zuerst in den Einstellungen einen Job an.", "Add a job in Settings first."))); return; }
    const c = (k) => (fig[k] == null ? null : cent(fig[k])), old = fig.id && slips.find((s) => s.id === fig.id), months = Array.from({ length: 18 }, (_, i) => otherMonth(thisMonth(), -i)); if (fig.month && !months.includes(fig.month)) months.push(fig.month);
    const sure = fig.adds ? t("Gelesen, und die Summe geht auf. Vergleichen Sie kurz mit Ihrer Abrechnung.", "Read, and the sum adds up. Compare briefly with your payslip.") + (fig.pay && fig.pay.length > 1 ? t(" Auch die Zeilen, aus denen das Brutto besteht, sind gelesen.", " The lines that make up the gross have been read too.") : "") : fig.gross > 0 ? t("Gelesen, aber die Abzüge ergeben nicht genau das Netto. Bitte prüfen Sie jede Zahl.", "Read, but the deductions don't lead exactly to the net pay. Please check every number.") : "";
    show(t("Zahlen der Abrechnung", "The payslip's numbers"), say && set(el("p", "error", say), { role: "alert" }), fromFile && sure && el("p", fig.adds ? "ok-line" : "small-print", sure), form([
      field(t("Job", "Job"), "job", old ? old.jobId : whichJob(fig, jobs), { options: jobs.map((j) => [j.id, j.name]) }), field(t("Abrechnung für", "Payslip for"), "month", fig.month || otherMonth(thisMonth(), today().slice(8) > "20" ? 0 : -1), { options: months.map((m) => [m, monthName(m)]) }),
      amountField(`${t("Brutto", "Gross")} (${sym()})`, "gross", c("gross"), { hint: t("oft „Gesamtbrutto“", "often “Gesamtbrutto”") }), amountField(`${t("Steuerbrutto", "Taxable gross")} (${sym()})`, "taxed", c("taxed"), { hint: t("nur wenn kleiner als das Brutto", "“Steuerbrutto”, only if smaller than the gross") }),
      field(t("Gearbeitete Stunden", "Hours worked"), "hours", fig.hours == null ? "" : String(fig.hours).replace(".", de ? "," : "."), { inputMode: "decimal", autocomplete: "off", hint: t("mit Mehrarbeit, ohne Urlaub", "with overtime, without holiday") }), amountField(`${t("Lohn dafür", "Pay for them")} (${sym()})`, "worked", fig.worked === fig.gross ? null : c("worked"), { hint: t("ohne Urlaub, Zuschläge, Zeitkonto", "without holiday, bonuses, time account") }),
      ...P.LINES.map((k) => amountField(`${nameLine(k)} (${sym()})`, k, c(k))), amountField(`${t("Netto", "Net")} (${sym()})`, "net", c("net"), { hint: t("„Nettoverdienst“, vor weiteren Abzügen", "“Nettoverdienst”, before other deductions") }), amountField(`${t("Ausgezahlt", "Paid out")} (${sym()})`, "payout", c("payout")),
      field(t("Steuerklasse", "Tax class"), "taxClass", fig.taxClass || "", { options: [["", t("steht nicht drauf", "not on it")], ...ROMAN.map((r, i) => [i + 1, r])] }),
    ], t("Prüfen", "Check"), async (x) => {
      const f = { month: x.month.value }; for (const k of ["gross", "taxed", "worked", ...P.LINES, "net", "payout"]) { const v = x[k].value.trim(); if (!v) continue; const a = amountOf(v); if (a == null) stop4(t(`„${v}“ ist kein Betrag.`, `“${v}” isn't an amount.`)); f[k] = a / 100; }
      if (!(f.gross > 0)) stop4(t("Das Brutto fehlt.", "The gross pay is missing.")); if (f.net == null && f.payout != null) f.net = f.payout; if (f.net == null) stop4(t("Das Netto fehlt.", "The net pay is missing.")); if (f.net > f.gross) stop4(t("Das Netto kann nicht höher als das Brutto sein.", "The net pay can't be higher than the gross pay."));
      if (f.taxed > f.gross) stop4(t("Das Steuerbrutto kann nicht höher als das Brutto sein.", "The taxable gross can't be higher than the gross pay.")); if (f.taxed === f.gross) delete f.taxed; if (!f.worked) delete f.worked;
      // What was read from the file and isn't in the form stays with it, as long as the numbers it belongs to are the same.
      if (fig.insured != null && f.gross === fig.gross && f.taxed === fig.taxed) f.insured = fig.insured; if (fig.pay && f.gross === fig.gross && (f.worked ?? f.gross) === (fig.worked ?? f.gross)) f.pay = fig.pay; if (fig.account) f.account = fig.account;
      const h = x.hours.value.trim() && B.cents(x.hours.value); if (h) f.hours = Math.abs(h) / 100; if (x.taxClass.value) f.taxClass = Number(x.taxClass.value);
      const s = { id: old ? old.id : uid(), jobId: x.job.value, name: jobs.find((j) => j.id === x.job.value).name, fig: f, at: today(), state: "sums" }; slips = slips.filter((o) => o.id !== s.id && !(o.jobId === s.jobId && o.fig.month === f.month)).concat(s).slice(-60); await saveSlips(); await slipReport(s, true);
    }), note(t("Gespeichert werden nur diese Zahlen, verschlüsselt auf diesem Gerät. Die Datei selbst wird nicht aufbewahrt.", "Only these numbers are kept, encrypted on this device. The file itself isn't.")));
  }
  function periodOf(jobId, month) { for (const d of ["15", "01", "28"]) { const p = app().period(jobId, `${month}-${d}`); if (p.end.startsWith(month)) return p; } return app().period(jobId, `${month}-15`); }
  async function judge(s) {
    const here = app().work().jobs.some((j) => j.id === s.jobId); let own = null, per = null, r = null, rates = null;
    if (here) { per = periodOf(s.jobId, s.fig.month); const p = (await app().pays(per.payday, per.payday)).find((x) => x.jobId === s.jobId && x.start === per.start); own = p ? { gross: p.gross, hours: Math.round(p.hours * 100) / 100, shifts: p.shifts.length, list: p.shifts } : null; }
    if (here && app().german()) try { rates = await app().rates(Number((per ? per.end : s.fig.month).slice(0, 4))); } catch { /* sums only */ }
    r = P.compare(s.fig, own, here ? app().payInput(s.jobId, s.fig.gross) : {}, rates); r.per = per; r.rates = rates;
    const st = r.ok === null ? "sums" : r.ok && (!own || r.grossOk) && Math.abs(r.other) < .02 ? "ok" : "diff"; if (st !== s.state) { s.state = st; saveSlips(); redraw(); }
    return r;
  }
  // What a line is, how it comes about with these very numbers, and where the law says so.
  function explain(k, r) {
    const a = r.calc, i = a.input, d = a.details, si = r.rates.socialInsurance, mini = a.appliedRules === "minijob", base = d.insuranceBase, half = d.employeeRates[k];
    const less = d.totalInsuranceBase > base, extra = i.children === 0 && i.age >= si.care.childlessSurchargeFromAge ? si.care.childlessSurcharge : 0, on = less ? t(`${euro(base)} (im Midijob zählt weniger als Ihr Brutto, § 20 Abs. 2a SGB IV)`, `${euro(base)} (in a midijob less than your gross counts, § 20 (2a) SGB IV)`) : euro(Math.min(base, k === "health" || k === "care" ? si.health.ceilingMonthly : si.pension.ceilingMonthly));
    const none = mini ? t("Im Minijob fällt sie für Sie nicht an.", "In a minijob you don't pay it.") : a.appliedRules === "student" ? t("Als Werkstudent zahlen Sie sie nicht über den Job.", "As a working student you don't pay it through the job.") : t("In Ihrem Fall fällt nichts an.", "Nothing is due in your case.");
    return {
      wageTax: [t("Eine Vorauszahlung auf Ihre Einkommensteuer. Zu viel Gezahltes gibt es mit der Steuererklärung zurück.", "An advance payment of your income tax. If it was too much, you get it back with your tax return."), mini ? t("Im Minijob zahlt der Arbeitgeber sie in der Regel pauschal.", "In a minijob the employer normally pays it as a flat rate.") : t(`Steuerklasse ${ROMAN[i.taxClass - 1]}. Auf das Jahr gerechnet bleiben nach den Freibeträgen ${euro(d.taxableIncomeYearly)} zu versteuern; ein Zwölftel der Steuer darauf sind ${euro(a.monthly.wageTax)}.`, `Tax class ${ROMAN[i.taxClass - 1]}. Over the year, ${euro(d.taxableIncomeYearly)} is taxable after allowances; one twelfth of the tax on it is ${euro(a.monthly.wageTax)}.`)],
      solidarity: [t("Ein Zuschlag zur Lohnsteuer, den nur höhere Einkommen zahlen.", "A surcharge on wage tax that only higher incomes pay."), t(`Bis ${euro(r.rates.solidarity.threshold)} Lohnsteuer im Jahr fällt er nicht an, darüber steigt er auf ${pct(r.rates.solidarity.rate)} der Lohnsteuer (Steuerklasse III: doppelte Grenze).`, `Up to ${euro(r.rates.solidarity.threshold)} of wage tax a year there is none; above that it rises to ${pct(r.rates.solidarity.rate)} of the wage tax (class III: twice the limit).`)],
      church: [t("Nur für Mitglieder einer Kirche, die Steuern erhebt.", "Only for members of a church that levies tax."), i.church && !mini ? t(`${pct(d.churchRate)} der Lohnsteuer in ${r.rates.states[i.state]}.`, `${pct(d.churchRate)} of the wage tax in ${r.rates.states[i.state]}.`) : t("Laut Ihren Einstellungen sind Sie kein Mitglied.", "According to your settings you're not a member.")],
      health: [t("Ihr Anteil an der gesetzlichen Krankenversicherung. Der Arbeitgeber zahlt dieselbe Hälfte.", "Your share of public health insurance. Your employer pays the same half."), half ? t(`${pct(si.health.rate)} allgemeiner Beitrag und ${pct(i.healthAdditionalRate, 2)} Zusatzbeitrag Ihrer Krankenkasse, geteilt durch zwei: ${pct(half, 3)} von ${on}.`, `${pct(si.health.rate)} general rate plus your insurer's extra rate of ${pct(i.healthAdditionalRate, 2)}, divided by two: ${pct(half, 3)} of ${on}.`) : none],
      care: [t("Für die Pflege im Alter und bei Krankheit.", "For care in old age and illness."), half && less && extra ? t(`Ihr Satz ist ${pct(half - extra, 2)} von ${on}. Dazu kommen ${pct(extra)} Zuschlag für Kinderlose ab ${si.care.childlessSurchargeFromAge} Jahren, berechnet von ${euro(d.totalInsuranceBase)}.`, `Your rate is ${pct(half - extra, 2)} of ${on}. On top comes the ${pct(extra)} surcharge for people without children from age ${si.care.childlessSurchargeFromAge}, taken from ${euro(d.totalInsuranceBase)}.`) : half ? t(`Ihr Satz ist ${pct(half, 2)} von ${on}. ${i.children === 0 && i.age >= si.care.childlessSurchargeFromAge ? `Darin sind ${pct(si.care.childlessSurcharge)} Zuschlag für Kinderlose ab ${si.care.childlessSurchargeFromAge} Jahren.` : i.childrenUnder25 >= si.care.discountFromChild ? "Darin ist der Abschlag für mehrere Kinder." : "Ohne Zuschlag für Kinderlose."}`, `Your rate is ${pct(half, 2)} of ${on}. ${i.children === 0 && i.age >= si.care.childlessSurchargeFromAge ? `It includes the ${pct(si.care.childlessSurcharge)} surcharge for people without children from age ${si.care.childlessSurchargeFromAge}.` : i.childrenUnder25 >= si.care.discountFromChild ? "It includes the discount for several children." : "Without the surcharge for people without children."}`) : none],
      pension: [t("Zählt für Ihre spätere Rente.", "Counts towards your later pension."), mini ? (half ? t(`Im Minijob zahlen Sie ${pct(half)}, der Arbeitgeber 15 %. Davon können Sie sich befreien lassen.`, `In a minijob you pay ${pct(half)} and your employer 15%. You can opt out of your part.`) : t("Sie haben sich davon befreien lassen.", "You've opted out of it.")) : half ? t(`${pct(si.pension.rate)}, geteilt mit dem Arbeitgeber: ${pct(half)} von ${on}.`, `${pct(si.pension.rate)}, shared with your employer: ${pct(half)} of ${on}.`) : none],
      unemployment: [t("Sichert Arbeitslosengeld, wenn Sie Ihre Stelle verlieren.", "Pays unemployment benefit if you lose your job."), half ? t(`${pct(si.unemployment.rate)}, geteilt mit dem Arbeitgeber: ${pct(half)} von ${on}.`, `${pct(si.unemployment.rate)}, shared with your employer: ${pct(half)} of ${on}.`) : none],
    }[k];
  }
  // The lines that make up the gross pay, and what to know about them.
  const PAY = { work: ["Normale Stunden", "Regular hours"], over: ["Mehrarbeit", "Overtime"], vacation: ["Urlaub", "Holiday pay"], sick: ["Krankheit", "Sick pay"], holiday: ["Feiertag", "Public holiday"], account: ["Zeitkonto", "Time account"], bonus: ["Zuschläge", "Bonuses"], other: ["Weitere Zahlung", "Other payment"] };
  function payNotes(f, r) {
    const has = (k) => f.pay.filter((p) => p.k === k), sum = (k, key = "s") => has(k).reduce((a, p) => a + (p[key] || 0), 0), l = [], bonus = sum("bonus"), hrs = sum("account", "n");
    if (has("over").length) l.push(t("Mehrarbeit: Ob es dafür einen Zuschlag gibt, steht in Ihrem Arbeits- oder Tarifvertrag.", "Overtime: your contract or collective agreement says whether it pays a bonus."));
    if (has("vacation").length) l.push(t("Urlaub wird mit dem Durchschnitt der letzten 13 Wochen bezahlt (§ 11 BUrlG). Der Satz kann deshalb von Ihrem Stundenlohn abweichen.", "Holiday is paid at your average of the last 13 weeks (§ 11 BUrlG), so the rate can differ from your hourly pay."));
    if (has("sick").length) l.push(t("Bei Krankheit zahlt der Arbeitgeber bis zu sechs Wochen lang weiter (§ 3 EntgFG).", "When you're ill, your employer keeps paying for up to six weeks (§ 3 EntgFG)."));
    if (has("holiday").length) l.push(t("Fällt Arbeit wegen eines Feiertags aus, wird sie trotzdem bezahlt (§ 2 EntgFG).", "Work that falls away because of a public holiday is still paid (§ 2 EntgFG)."));
    if (hrs < 0) l.push(t(`Zeitkonto: ${num(-hrs)} Stunden haben Sie gearbeitet, sie werden aber erst später bezahlt. Deshalb gehen sie hier vom Lohn ab.`, `Time account: you worked ${num(-hrs)} hours that will be paid later, so they come off this month's pay.`)); else if (hrs > 0) l.push(t(`Zeitkonto: ${num(hrs)} Stunden aus früheren Monaten werden jetzt bezahlt.`, `Time account: ${num(hrs)} hours from earlier months are paid now.`));
    if (bonus > 0) l.push(Math.abs(bonus - r.taxFree) < .02 ? t(`Zuschläge: Die ${euro(bonus)} sind steuer${Math.abs(r.insuranceFree - r.taxFree) < .02 ? "- und beitrags" : ""}frei. Für Nacht-, Sonntags- und Feiertagsarbeit gilt das in festen Grenzen, nachts zum Beispiel bis 25 % des Stundenlohns (§ 3b EStG).`, `Bonuses: the ${euro(bonus)} is free of tax${Math.abs(r.insuranceFree - r.taxFree) < .02 ? " and contributions" : ""}. That holds for night, Sunday and holiday work within fixed limits, at night for example up to 25% of the hourly pay (§ 3b EStG).`) : t("Zuschläge für Nacht-, Sonntags- und Feiertagsarbeit sind in festen Grenzen steuerfrei (§ 3b EStG).", "Bonuses for night, Sunday and holiday work are tax-free within fixed limits (§ 3b EStG)."));
    return l;
  }
  function reasonText(x, r) {
    const yes = (v) => (v ? t("ja", "yes") : t("nein", "no")), midi = r.rates.midijob;
    return { full: () => (x.slip ? t(`Abgezogen sind die vollen Beiträge. Bei einem regelmäßigen Monatslohn von ${euro(midi.lowerMonthly)} bis ${whole(midi.upperMonthly)} gelten aber ermäßigte (Midijob, § 20 Abs. 2a SGB IV).${x.more > 0 ? ` Dann wären es ${euro(x.more)} weniger.` : ""} Richtig sind die vollen Beiträge, wenn Ihr regelmäßiger Lohn höher ist. Dabei zählen alle Jobs zusammen und auch Zahlungen wie Weihnachtsgeld.`, `Full contributions were deducted. With a regular monthly pay from ${euro(midi.lowerMonthly)} to ${whole(midi.upperMonthly)}, reduced ones apply (midijob, § 20 (2a) SGB IV).${x.more > 0 ? ` That would be ${euro(x.more)} less.` : ""} Full contributions are right if your regular pay is higher. All jobs count together, and so do payments such as a Christmas bonus.`) : t(`Abgezogen sind ermäßigte Beiträge wie im Midijob. In Verdiento steht, dass Ihr regelmäßiger Lohn über ${whole(midi.upperMonthly)} liegt.`, `Reduced contributions were deducted, as in a midijob. Verdiento says your regular pay is above ${whole(midi.upperMonthly)}.`)),
      taxClass: () => t(`Ihr Arbeitgeber rechnet mit Steuerklasse ${ROMAN[x.slip - 1]}, Verdiento mit ${ROMAN[x.app - 1]}.`, `Your employer uses tax class ${ROMAN[x.slip - 1]}, Verdiento uses ${ROMAN[x.app - 1]}.`), church: () => t(`Kirchensteuer: laut Abrechnung ${yes(x.slip)}, laut Ihren Einstellungen ${yes(x.app)}.`, `Church tax: ${yes(x.slip)} on the payslip, ${yes(x.app)} in your settings.`),
      extraRate: () => t(`Ihre Krankenkasse nimmt ${pct(x.slip, 2)} Zusatzbeitrag, Verdiento rechnet mit ${pct(x.app, 2)}.`, `Your health insurer charges an extra rate of ${pct(x.slip, 2)}, Verdiento uses ${pct(x.app, 2)}.`), children: () => t(`Der Beitrag zur Pflegeversicherung passt zu ${x.slip ? (x.slip === 1 ? "einem Kind" : `${x.slip} Kindern`) : "Kinderlosen ab 23 Jahren"}, in Ihren Einstellungen ${x.app === 1 ? "steht" : "stehen"} ${x.app}.`, `The care insurance fits ${x.slip ? (x.slip === 1 ? "one child" : `${x.slip} children`) : "someone from age 23 without children"}; your settings say ${x.app}.`),
      category: () => t(`Die Abzüge passen zu: ${KIND[x.slip][0]}. In Verdiento steht: ${KIND[x.app][0]}.${x.app === "student" && x.slip === "parttime" ? " Wer studiert und in der Vorlesungszeit höchstens 20 Stunden in der Woche arbeitet, zahlt über den Job in der Regel nur die Rentenversicherung. Fragen Sie, ob das Lohnbüro Ihre Immatrikulationsbescheinigung hat." : ""}`, `The deductions fit: ${KIND[x.slip][1]}. Verdiento has: ${KIND[x.app][1]}.${x.app === "student" && x.slip === "parttime" ? " Students who work up to 20 hours a week in term time normally pay only pension insurance through the job. Ask whether your payroll office has your certificate of enrolment." : ""}`), optOut: () => (x.slip ? t("Sie sind im Minijob von der Rentenversicherung befreit. Verdiento rechnet noch mit dem Beitrag.", "You've opted out of pension insurance in your minijob. Verdiento still counts the contribution.") : t("Vom Minijob geht ein Rentenbeitrag ab. In Verdiento steht, dass Sie davon befreit sind.", "Your minijob pays a pension contribution. Verdiento says you've opted out.")) }[x.key]();
  }
  async function slipReport(s, isNew = false) {
    const r = await judge(s), f = s.fig, rep = el("article", "rep"), part = (title, ...k) => { const x = el("section", "rep-part", el("h4", "", title), ...k.filter(Boolean)); rep.append(x); return x; }, good = s.state === "ok", bad = r.lines.filter((l) => !l.ok);
    const heads = [], hours = r.own && !r.grossOk, dues = r.reasons.find((q) => q.key === "full" && q.slip), kind = r.reasons.find((q) => q.key === "category");
    if (good) heads.push(t("Die Abrechnung stimmt mit Verdiento überein.", "The payslip matches Verdiento."));
    else { if (hours) heads.push(r.grossDiff < 0 ? t(`Auf der Abrechnung stehen ${euro(-r.grossDiff)} brutto weniger als in Ihren Schichten.`, `The payslip shows ${euro(-r.grossDiff)} less gross than your shifts.`) : t(`Auf der Abrechnung stehen ${euro(r.grossDiff)} brutto mehr als in Ihren Schichten.`, `The payslip shows ${euro(r.grossDiff)} more gross than your shifts.`)); if (dues && dues.more > 0 && !kind) heads.push(t(`Abgezogen sind die vollen Versicherungsbeiträge statt der ermäßigten für Midijobs: ${euro(dues.more)} mehr.`, `Full insurance contributions were deducted instead of the reduced ones for midijobs: ${euro(dues.more)} more.`)); else if (bad.length) heads.push(bad.length === 1 ? t("Ein Abzug weicht ab.", "One deduction differs.") : t(`${bad.length} Abzüge weichen ab.`, `${bad.length} deductions differ.`)); if (Math.abs(r.other) >= .02) heads.push(t("Es gibt Abzüge, die weder Steuer noch Versicherung sind.", "There are deductions that are neither tax nor insurance.")); if (r.ok === null) heads.push(t("Nur die Summen sind geprüft, weil Steuer und Versicherung ausgeschaltet sind.", "Only the sums are checked, because tax and insurance are turned off.")); }
    rep.append(el("header", "rep-head", el("div", "", el("h3", "", t("Prüfung der Gehaltsabrechnung", "Payslip check")), el("p", "", `${s.name}, ${monthName(f.month)}`)), el("p", "rep-made", t(`Erstellt am ${full(today())} mit Verdiento`, `Made on ${full(today())} with Verdiento`))), el("p", `rep-verdict ${good ? "good" : s.state === "sums" ? "" : "bad"}`, el("span", "", good ? "✓" : "!"), el("span", "", heads.join(" "))),
      el("dl", "rep-three", ...[[t("Brutto", "Gross"), f.gross], [t("Abzüge", "Deductions"), f.gross - f.net], [t("Netto", "Net"), f.net]].map(([a, b]) => el("div", "", el("dt", "", a), money(cent(b), "dd")))));
    if (r.own) {
      const rows = [[r.workedOnly ? t("Lohn für gearbeitete Stunden", "Pay for hours worked") : t("Brutto", "Gross"), euro(r.workedOnly ? f.worked : f.gross), euro(r.own.gross), diffCell(r.grossDiff, r.grossOk)]]; if (f.hours) rows.push([t("Stunden", "Hours"), num(f.hours), num(r.own.hours), Math.abs(r.hoursDiff) < .05 ? okCell() : el("span", "off", `${r.hoursDiff > 0 ? "+" : "−"}${num(Math.abs(r.hoursDiff))}`)]);
      part(t("Arbeitszeit und Brutto", "Hours and gross pay"), note(t(`Verglichen mit Ihren ${r.own.shifts} Schichten vom ${long(r.per.start)} bis ${long(r.per.end)}.`, `Compared with your ${r.own.shifts} shifts from ${long(r.per.start)} to ${long(r.per.end)}.`)), table(["", N(t("Abrechnung", "Payslip")), N("Verdiento"), N(t("Unterschied", "Difference"))], rows), hours && shiftHint(r));
    } else if (r.per) part(t("Arbeitszeit und Brutto", "Hours and gross pay"), note(t(`Für ${long(r.per.start)} bis ${long(r.per.end)} sind in Verdiento keine Schichten eingetragen. Stunden und Brutto lassen sich deshalb nicht vergleichen.`, `There are no shifts in Verdiento for ${long(r.per.start)} to ${long(r.per.end)}, so hours and gross can't be compared.`)));
    if (f.pay && f.pay.length > 1) { const l = payNotes(f, r); part(t("Woraus das Brutto besteht", "What the gross is made of"), table(["", N(t("Betrag", "Amount"))], [...f.pay.map((p) => [p.n ? two(t(...PAY[p.k]), t(`${num(Math.abs(p.n))} Stunden zu ${euro(p.r)}`, `${num(Math.abs(p.n))} hours at ${euro(p.r)}`)) : t(...PAY[p.k]), p.s < 0 ? less(-p.s) : euro(p.s)]), { cls: "sum", cells: [nameLine("gross"), euro(f.gross)] }]), l.length && el("ul", "rep-why", ...l.map((x) => el("li", "", x)))); }
    if (f.account) { const a = f.account, rate = ((f.pay || []).find((p) => p.k === "work") || {}).r; part(t("Zeitkonto", "Time account"), table([t("Vorher", "Before"), N(t("Dazu", "Added")), N(t("Abgebaut", "Used")), N(t("Neuer Stand", "Now"))], [[num(a.before), num(a.plus), num(a.minus), t(`${num(a.after)} Std.`, `${num(a.after)} h`)]]), a.after > 0 && el("p", "", rate ? t(`Auf dem Konto liegen ${num(a.after)} Stunden, beim jetzigen Stundenlohn ${euro(a.after * rate)} brutto. Sie sind gearbeitet, aber noch nicht bezahlt. Am Ende des Jobs stehen sie Ihnen als freie Zeit oder Geld zu.`, `The account holds ${num(a.after)} hours, worth ${euro(a.after * rate)} gross at your current rate. You've worked them, but they aren't paid yet. When the job ends, they're due to you as time off or money.`) : t("Diese Stunden sind gearbeitet, aber noch nicht bezahlt.", "You've worked these hours, but they aren't paid yet."))); }
    const free = (what, n) => ({ cells: [what, euro(n), ...(r.lines.length ? [euro(n), ""] : [])] }), sameFree = Math.abs(r.taxFree - r.insuranceFree) < .02;
    const lines = r.lines.length ? r.lines : P.LINES.map((k) => ({ key: k, slip: Number(f[k]) || 0, app: null }));
    part(t("Vom Brutto zum Netto", "From gross to net"), r.lines.length && note(t("Verdiento hat die Abzüge mit dem Brutto der Abrechnung und Ihren Angaben neu berechnet.", "Verdiento worked out the deductions again, using the payslip's gross and your details.")), table(["", N(t("Abrechnung", "Payslip")), ...(r.lines.length ? [N("Verdiento"), N(t("Unterschied", "Difference"))] : [])], [
      { cls: "strong", cells: [soft(nameLine("gross")), euro(f.gross), ...(r.lines.length ? [euro(f.gross), ""] : [])] }, ...(sameFree ? (r.taxFree ? [free(t("davon steuer- und beitragsfrei", "of it free of tax and contributions"), r.taxFree)] : []) : [...(r.taxFree ? [free(t("davon steuerfrei", "of it tax-free"), r.taxFree)] : []), ...(r.insuranceFree ? [free(t("davon beitragsfrei", "of it free of contributions"), r.insuranceFree)] : [])]), ...lines.filter((l) => l.slip || l.app).map((l) => ({ cells: [soft(nameLine(l.key)), less(l.slip), ...(r.lines.length ? [less(l.app), diffCell(l.diff, l.ok)] : [])] })),
      ...(Math.abs(r.other) >= .02 ? [{ cells: [t("Weitere Abzüge", "Other deductions"), r.other > 0 ? "−" + euro(r.other) : "+" + euro(-r.other), ...(r.lines.length ? [euro(0), el("span", "off", signed(cent(-r.other)))] : [])] }] : []),
      { cls: "sum", cells: [soft(nameLine("net")), euro(f.net), ...(r.lines.length ? [euro(r.calc.monthly.net), diffCell(r.net.diff, r.net.ok)] : [])] }, ...(f.payout != null && Math.abs(f.payout - f.net) > .01 ? [{ cells: [t("Ausgezahlt", "Paid out"), euro(f.payout), ...(r.lines.length ? ["", ""] : [])] }] : [])]));
    if (r.calc && !r.ok) {
      const x = part(t("Woran es liegt", "Why they differ")), l = el("ul", "rep-why", ...r.reasons.map((q) => el("li", "", reasonText(q, r)))); if (r.reasons.length) x.append(l);
      // Full contributions are never taken over just like that: first the person has to know that their regular pay is really that high.
      const usable = r.reasons.filter((q) => !(q.key === "taxClass" && q.slip > 5) && q !== dues);
      if (r.reasons.solved) x.append(note(t("Damit ist jeder Unterschied bei den Abzügen erklärt.", "That explains every difference in the deductions."))); else x.append(note(t("Keine Einstellung erklärt den Unterschied ganz. Häufige Gründe: eine Einmalzahlung wie Weihnachtsgeld, eine Nachzahlung aus einem anderen Monat, ein eingetragener Freibetrag, eine Betriebsrente oder ein Sachbezug. Findet sich nichts davon auf der Abrechnung, fragen Sie im Lohnbüro nach.", "No setting explains the difference completely. Common reasons: a one-off payment such as a Christmas bonus, back pay from another month, a registered tax allowance, a company pension or a benefit in kind. If none of these is on the payslip, ask your payroll office.")));
      if (usable.length) x.append(el("div", "btn-row no-print", btn(t("In meine Einstellungen übernehmen", "Use this in my settings"), "primary small", async () => { await app().takeFromSlip(s.jobId, usable); app().toast(t("Übernommen. Ihre Zahltage rechnen jetzt genauso.", "Done. Your paydays now use the same.")); slipReport(s); })));
      if (dues) x.append(note(t("Fragen Sie im Lohnbüro nach, wenn Sie regelmäßig weniger verdienen. Zu viel gezahlte Beiträge werden erstattet (§ 26 SGB IV). Der Anspruch verjährt vier Jahre nach Ablauf des Jahres, in dem sie gezahlt wurden. Für die Rente zählt auch im Midijob Ihr voller Lohn.", "Ask your payroll office if you regularly earn less. Contributions paid by mistake are refunded (§ 26 SGB IV). The claim lapses four years after the end of the year in which they were paid. In a midijob your full pay still counts towards your pension.")),
        el("div", "btn-row no-print", btn(t(`Mein Lohn liegt regelmäßig über ${whole(r.rates.midijob.upperMonthly)}`, `My regular pay is above ${whole(r.rates.midijob.upperMonthly)}`), "ghost small", async () => { await app().takeFromSlip(s.jobId, [dues]); app().toast(t("Gemerkt. Verdiento rechnet für diesen Job jetzt mit vollen Beiträgen.", "Noted. Verdiento now uses full contributions for this job.")); slipReport(s); })));
    }
    if (r.calc) part(t("Jede Zeile erklärt", "Every line explained"), ...r.lines.map((l) => { const [what, how] = explain(l.key, r), d = el("details", "", el("summary", "", el("span", "", nameLine(l.key)), money(cent(l.slip))), el("p", "", what), el("p", "", how), !l.ok && el("p", "", t(`Auf der Abrechnung stehen ${euro(l.slip)}, berechnet sind ${euro(l.app)}.`, `The payslip says ${euro(l.slip)}, calculated is ${euro(l.app)}.`)), el("p", "src", t("Im Gesetz: ", "In the law: "), lawLink(l.key))); if (!l.ok) d.open = true; return d; }),
      el("p", "", t(`Ihr Arbeitgeber zahlt zusätzlich etwa ${euro(r.calc.monthly.employerContributions)} für Ihre Versicherungen und Abgaben. Zusammen kostet Ihre Arbeit ihn ${euro(r.calc.monthly.employerCost)}.`, `On top, your employer pays about ${euro(r.calc.monthly.employerContributions)} for your insurance and levies. In total your work costs them ${euro(r.calc.monthly.employerCost)}.`)));
    rep.append(el("p", "rep-foot", t(`Berechnet nach den Werten für ${r.rates ? r.rates.year : f.month.slice(0, 4)}. Eine Schätzung, keine Steuer- oder Rechtsberatung. Ihr Recht auf eine verständliche Abrechnung steht in § 108 GewO.`, `Worked out with the ${r.rates ? r.rates.year : f.month.slice(0, 4)} figures. An estimate, not tax or legal advice. Your right to a clear payslip is in § 108 GewO.`)));
    show(t("Gehaltsabrechnung", "Payslip"), rep, el("div", "sheet-actions", btn(t("Löschen", "Delete"), "danger", async () => { if (!confirm(t("Diese Prüfung löschen?", "Delete this check?"))) return; slips = slips.filter((o) => o.id !== s.id); await saveSlips(); dialog.close(); redraw(); }), btn(t("Zahlen ändern", "Edit numbers"), "ghost", () => slipForm({ ...s.fig, id: s.id })), el("span", "spacer"), s.state === "diff" && btn(t("Frage ans Lohnbüro kopieren", "Copy a question for payroll"), "ghost", () => ask(s, r)), !native && btn(t("Drucken oder als PDF sichern", "Print or save as PDF"), "primary", () => print(rep))));
    if (isNew && s.state === "diff") tell("income", "slip" + s.id, t("Abrechnung weicht ab", "Payslip differs"), `${s.name}, ${monthName(f.month)}: ${heads[0]}`, true); if (isNew) redraw();
  }
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const okCell = () => el("span", "fits", t("stimmt", "fits")), diffCell = (d, ok) => (ok ? okCell() : el("span", "off", signed(cent(d))));
  // Which shift would explain missing pay?
  function shiftHint(r) {
    const miss = -r.grossDiff; if (miss <= 0) return note(t("Fehlt in Verdiento eine Schicht, oder gab es einen Zuschlag? Tragen Sie sie nach, dann stimmt der Vergleich.", "Is a shift missing in Verdiento, or was there a bonus? Add it, and the comparison will be right."));
    const one = r.own.list.filter((s) => Math.abs(s.pay - miss) <= .05), say = (s) => t(`${long(s.date)}, ${s.start}–${s.end} (${euro(s.pay)})`, `${long(s.date)}, ${s.start}–${s.end} (${euro(s.pay)})`);
    return el("p", "", one.length === 1 ? t(`Genau so viel wert ist diese Schicht: ${say(one[0])}. Fragen Sie nach, ob sie abgerechnet wurde.`, `This shift is worth exactly that much: ${say(one[0])}. Ask whether it was included.`)
      : one.length ? t(`Genau so viel wert ist jede dieser Schichten: ${one.slice(0, 4).map(say).join("; ")}. Fragen Sie nach, ob eine davon fehlt.`, `Each of these shifts is worth exactly that much: ${one.slice(0, 4).map(say).join("; ")}. Ask whether one of them is missing.`) : t("Prüfen Sie, ob alle Schichten, Pausen und der Stundenlohn richtig übernommen wurden.", "Check whether all shifts, breaks and the hourly rate were taken over correctly."));
  }
  // The question itself is in German: that's the language of the payroll office.
  async function ask(s, r) {
    const d = (n) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n), dd = (x) => x.split("-").reverse().join("."), l = ["Guten Tag,", "", `in meiner Abrechnung für ${at(s.fig.month + "-01").toLocaleDateString("de-DE", { month: "long", year: "numeric" })} ist mir etwas aufgefallen:`, ""];
    const dues = r.reasons.find((q) => q.key === "full" && q.slip), student = r.reasons.some((q) => q.key === "category" && q.app === "student" && q.slip === "parttime"), m = r.rates && r.rates.midijob, insured = ["health", "care", "pension", "unemployment"];
    if (r.own && !r.grossOk) l.push(`- ${r.workedOnly ? "Lohn für gearbeitete Stunden" : "Brutto"}: abgerechnet ${d(r.workedOnly ? s.fig.worked : s.fig.gross)}, nach meinen Aufzeichnungen ${d(r.own.gross)} (${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(r.own.hours)} Stunden vom ${dd(r.per.start)} bis ${dd(r.per.end)}).`);
    if (student) l.push("- Sozialversicherung: Abgezogen sind Beiträge zur Kranken-, Pflege- und Arbeitslosenversicherung. Ich studiere und arbeite als Werkstudent. Fällt dann nicht nur die Rentenversicherung an? Falls Ihnen meine Immatrikulationsbescheinigung fehlt, reiche ich sie gern nach.");
    if (dues) l.push(`- Sozialversicherung: Abgezogen sind die vollen Beiträge. Bei einem regelmäßigen Entgelt von ${d(m.lowerMonthly)} bis ${d(m.upperMonthly)} im Monat gilt der Übergangsbereich (Midijob, § 20 Abs. 2a SGB IV).${dues.more > 0 && !student ? ` Nach meiner Rechnung wären es dann ${d(dues.more)} weniger.` : ""} Von welchem regelmäßigen Entgelt gehen Sie bei mir aus?`);
    r.lines.filter((x) => !x.ok && !((dues || student) && insured.includes(x.key))).forEach((x) => l.push(`- ${LINE[x.key][0]}: abgezogen ${d(x.slip)}, nach meiner Rechnung ${d(x.app)}.`)); if (r.other >= .02) l.push(`- Weitere Abzüge von ${d(r.other)}, die ich nicht zuordnen kann.`);
    l.push("", "Könnten Sie das bitte prüfen und mir kurz erklären, wie sich der Betrag ergibt?", "", "Vielen Dank und freundliche Grüße");
    try { await navigator.clipboard.writeText(l.join("\n")); app().toast(t("Text kopiert. Fügen Sie ihn in eine E-Mail ein und prüfen Sie ihn vor dem Senden.", "Text copied, in German. Paste it into an email and read it before you send it.")); } catch { app().toast(t("Kopieren hat nicht geklappt.", "Couldn't copy.")); }
  }

  /* ---------- the month's report ---------- */
  async function report(month) {
    const [m, last] = await Promise.all([model(month), model(otherMonth(month, -1))]), rep = el("article", "rep"), part = (title, ...k) => rep.append(el("section", "rep-part", el("h4", "", title), ...k.filter(Boolean))), now = month === thisMonth();
    rep.append(el("header", "rep-head", el("div", "", el("h3", "", t("Monatsbericht", "Month's report")), el("p", "", monthName(month) + (now ? t(", bis heute", ", so far") : ""))), el("p", "rep-made", t(`Erstellt am ${full(today())} mit Verdiento`, `Made on ${full(today())} with Verdiento`))),
      el("dl", "rep-three", ...[[t("Einnahmen", "Income"), m.income], [t("Ausgaben", "Spending"), m.spent + m.ahead], [m.left < 0 ? t("Fehlt", "Short by") : t("Bleibt", "Left over"), Math.abs(m.left)]].map(([a, b]) => el("div", "", el("dt", "", a), money(b, "dd")))));
    const when = (x, d) => (x.here || x.got ? t(`da, ${day(d)}`, `arrived ${day(d)}`) : x.missing ? t("noch nicht auf dem Konto", "not on the account yet") : t(`erwartet ${day(d)}`, `expected ${day(d)}`));
    const gapText = (p) => { const d = p.got ? p.got.cents - cent(p.net) : 0; return Math.abs(d) <= Math.max(200, cent(p.net) * .02) ? "" : d < 0 ? t(`, ${eur(-d)} weniger als berechnet`, `, ${eur(-d)} less than calculated`) : t(`, ${eur(d)} mehr als berechnet`, `, ${eur(d)} more than calculated`); };
    if (m.pays.length || m.invoices.length || m.other.length) part(t("Einnahmen", "Income"), table([t("Von", "From"), t("Zeitraum", "Period"), N(t("Brutto", "Gross")), N(t("Steuern", "Taxes")), N(t("Versicherung", "Insurance")), N(t("Auf dem Konto", "On the account"))], [
      ...m.pays.map((p) => [two(p.name, when(p, p.got ? p.got.date : p.payday) + gapText(p)), `${day(p.start)} – ${day(p.end)}`, euro(p.gross), p.result ? less(p.result.monthly.taxes) : "", p.result ? less(p.result.monthly.insurance) : "", eur(p.cents)]), ...m.invoices.map((v) => [two(v.name || t("Rechnung", "Invoice"), when(v, v.date)), v.no, eur(v.cents), "", "", eur(v.cents)]), ...m.other.map((i) => [two(i.name || nameCat(i.cat), t(`da, ${day(i.date)}`, `arrived ${day(i.date)}`)), nameCat(i.cat), "", "", "", eur(i.cents)]), { cls: "sum", cells: [t("Zusammen", "Total"), "", "", "", "", eur(m.income)] }], "inc"));
    else part(t("Einnahmen", "Income"), note(t("In diesem Monat gab es keine Einnahmen.", "There was no income this month.")));
    const calc = m.pays.filter((p) => p.result); if (calc.length) {
      const cols = calc.slice(0, 4), rows = P.LINES.filter((k) => calc.some((p) => p.result.monthly[k])).map((k) => [nameLine(k), ...cols.map((p) => euro(p.result.monthly[k])), ...(calc.length > 1 ? [euro(add(calc, (p) => p.result.monthly[k]))] : [])]);
      part(t("Steuern und Versicherung im Einzelnen", "Taxes and insurance in detail"), table(["", ...cols.map((p) => N(p.name)), ...(calc.length > 1 ? [N(t("Zusammen", "Total"))] : [])], [...rows, { cls: "sum", cells: [t("Abgezogen", "Taken off"), ...cols.map((p) => euro(p.result.monthly.taxes + p.result.monthly.insurance)), ...(calc.length > 1 ? [euro(add(calc, (p) => p.result.monthly.taxes + p.result.monthly.insurance))] : [])] }]), note(t(`Ihre Arbeitgeber zahlen zusätzlich etwa ${euro(add(calc, (p) => p.result.monthly.employerContributions))}. So viel kosten Ihre Versicherungen und Abgaben sie.`, `On top, your employers pay about ${euro(add(calc, (p) => p.result.monthly.employerContributions))} for your insurance and levies.`)));
    }
    const cats = Object.entries(m.cats).sort((a, b) => b[1] - a[1]), top = cats.length ? cats[0][1] : 1;
    part(t("Ausgaben nach Kategorie", "Spending by category"), cats.length ? table([t("Kategorie", "Category"), "", N(t("Betrag", "Amount")), N(t("Anteil", "Share")), N(monthName(last.month, false))], [...cats.map(([c, v]) => { const b = el("i", "rep-bar"); b.style.setProperty("width", `${Math.max(2, (v / top) * 100).toFixed(1)}%`); return [nameCat(c), b, eur(v), pct(v / m.spent, 0), last.cats[c] ? eur(last.cats[c]) : "–"]; }), { cls: "sum", cells: [t("Zusammen", "Total"), "", eur(m.spent), "100 %".replace(" ", de ? " " : ""), eur(last.spent)] }], "cats") : note(t("Noch keine Ausgaben in diesem Monat.", "No spending this month yet.")));
    if (m.bills.length) part(t("Feste Zahlungen", "Regular payments"), table([t("Name", "Name"), N(t("Betrag", "Amount"))], [...m.bills.map((b) => [two(b.name, b.hit ? t(`abgebucht am ${day(b.hit.date)}`, `collected on ${day(b.hit.date)}`) : b.done ? t(`am ${day(b.on)} fällig gewesen, zählt als bezahlt`, `was due on ${day(b.on)}, counted as paid`) : t(`kommt noch, am ${day(b.on)}`, `still to come, on ${day(b.on)}`)), eur(b.cents)]), { cls: "sum", cells: [t("Zusammen", "Total"), eur(add(m.bills, (b) => b.cents))] }]));
    const checked = slips.filter((s) => s.fig.month === month || m.pays.some((p) => p.jobId === s.jobId && p.end.startsWith(s.fig.month))); if (checked.length) part(t("Geprüfte Abrechnungen", "Payslips checked"), table([t("Job", "Job"), t("Monat", "Month"), N(t("Netto", "Net")), t("Ergebnis", "Result")], checked.map((s) => [s.name, monthName(s.fig.month), euro(s.fig.net), STATES[s.state]()])));
    rep.append(el("p", "rep-foot", t("Lohn, der noch nicht auf einem eingelesenen Kontoauszug steht, ist aus Ihren Schichten berechnet. Eine Schätzung, keine Steuerberatung. Alle Daten liegen verschlüsselt nur auf diesem Gerät.", "Pay that isn't on a bank statement yet is worked out from your shifts. An estimate, not tax advice. All data is kept encrypted on this device only.")));
    show(t("Berichte", "Reports"), el("div", "rep-nav", set(btn("‹", "ghost icon", () => report(otherMonth(month, -1))), { ariaLabel: t("Vorheriger Monat", "Previous month") }), el("b", "", monthName(month)), set(btn("›", "ghost icon", () => report(otherMonth(month, 1))), { ariaLabel: t("Nächster Monat", "Next month"), disabled: now })), rep, el("div", "sheet-actions", btn(t("Buchungen des Monats", "The month's entries"), "ghost", () => allItems("", month)), el("span", "spacer"), !native && btn(t("Drucken oder als PDF sichern", "Print or save as PDF"), "primary", () => print(rep))));
  }
  function print(rep) {
    const c = rep.cloneNode(true); c.querySelectorAll("details").forEach((d) => { d.open = true; }); c.querySelectorAll(".no-print").forEach((d) => d.remove()); const sec = el("section", "", c); sec.setAttribute("translate", "no"); $("#print").replaceChildren(sec); dialog.close(); setTimeout(() => window.print(), 350);
  }

  /* ---------- notices ---------- */
  // Each one comes once (its key). While Verdiento is open it can also use the device's own notifications.
  function tell(kind, key, title, text, quiet = false) {
    if (!book.tell[kind] || notices.some((n) => n.key === key)) return;
    notices = [{ key, at: Date.now(), kind, title, text }, ...notices].slice(0, 60); saveNotices(); drawBell(true); if (book.tell.system && !quiet && !DEMO) system(kind, title, text, key);
  }
  // On a locked screen anyone can read along. Names and amounts appear there only if that is switched on (BSI TR-03174, O.Plat_4 and O.Plat_5).
  const PLAIN = { pay: ["Eine Zahlung wurde eingetragen.", "A payment was added."], income: ["Es gibt Neues zu Ihren Einnahmen.", "There's news about your income."], bills: ["Bald ist eine feste Zahlung oder eine Frist fällig.", "A regular payment or a deadline is coming up."], budget: ["Es gibt Neues zu Ihrem Budget.", "There's news about your budget."] };
  const detail = () => book.tell.detail && !document.body.classList.contains("hide-amounts");
  async function system(kind, title, text, key) {
    const open = detail(), o = { body: open ? text : t(PLAIN[kind][0], PLAIN[kind][1]), tag: key, icon: "icons/icon-192.png", lang: de ? "de" : "en" };
    if (!open) title = "Verdiento";
    try {
      const notes = app().notes; if (notes) { await notes.schedule({ notifications: [{ id: 3000 + (Date.now() % 100000), title, body: o.body, schedule: { at: new Date(Date.now() + 800) } }] }); return; }
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()); if (reg) await reg.showNotification(title, o); else new Notification(title, o);
    } catch { /* the notice is in the list anyway */ }
  }
  async function allowSystem() {
    const notes = app().notes; try { if (notes) { let p = await notes.checkPermissions(); if (p.display !== "granted") p = await notes.requestPermissions(); return p.display === "granted"; } return "Notification" in window && (await Notification.requestPermission()) === "granted"; } catch { return false; }
  }
  // Looks at the calendar and the budget. Runs when the app opens and after every change.
  function watch(m) {
    const now = today(), soon = plus(now, 1);
    m.pays.filter((p) => p.payday === now && !p.got).forEach((p) => tell("income", "day" + p.jobId + p.start, t("Heute ist Zahltag", "Today is payday"), t(`Etwa ${euro(p.net)} von ${p.name}. Lesen Sie Ihren Kontoauszug ein, um den Eingang abzugleichen.`, `About ${euro(p.net)} from ${p.name}. Read your bank statement to compare what arrived.`)));
    m.pays.filter((p) => p.missing).forEach((p) => tell("income", "miss" + p.jobId + p.start, t("Lohn noch nicht da", "Pay hasn't arrived"), t(`${p.name} hätte am ${long(p.payday)} zahlen sollen. Auf Ihrem Kontoauszug ist nichts davon zu sehen.`, `${p.name} should have paid on ${long(p.payday)}. It isn't on your bank statement.`)));
    m.bills.filter((b) => !b.hit && (b.on === soon || b.on === now)).forEach((b) => tell("bills", `bill${b.id}${b.on}`, b.on === now ? t(`Heute fällig: ${b.name}`, `Due today: ${b.name}`) : t(`Morgen fällig: ${b.name}`, `Due tomorrow: ${b.name}`), t(`${eur(b.cents)} gehen von Ihrem Konto ab.`, `${eur(b.cents)} will leave your account.`)));
    if (book.budget) { const u = (m.spent + m.ahead) / book.budget; if (u >= 1) tell("budget", "full" + m.month, t("Budget aufgebraucht", "Budget used up"), t(`Sie haben ${eur(m.spent + m.ahead)} von ${eur(book.budget)} verplant.`, `${eur(m.spent + m.ahead)} of ${eur(book.budget)} is spoken for.`)); else if (u >= .8) tell("budget", "80" + m.month, t("80 % des Budgets erreicht", "80% of your budget reached"), t(`Es bleiben ${eur(book.budget - m.spent - m.ahead)} bis ${long(m.to)}.`, `${eur(book.budget - m.spent - m.ahead)} left until ${long(m.to)}.`)); }
    Object.entries(book.limits).forEach(([c, max]) => { const v = m.cats[c] || 0; if (v > max) tell("budget", `limit${c}${m.month}`, t(`Grenze überschritten: ${nameCat(c)}`, `Over the limit: ${nameCat(c)}`), t(`${eur(v)} ausgegeben, ${eur(max)} waren geplant.`, `${eur(v)} spent, ${eur(max)} was planned.`)); });
    // A contract that costs more than before: said once, then counted with the new amount.
    m.bills.forEach((b) => { const f = b.hit && book.fixed.find((x) => x.id === b.id), more = f ? -b.hit.cents - f.cents : 0; if (more >= Math.max(20, f ? f.cents * .01 : 0) && ["deals", "home", "health", "travel"].includes(f.cat)) { tell("bills", "price" + f.id + b.hit.id, t(`${f.name} kostet mehr`, `${f.name} costs more`), t(`${eur(-b.hit.cents)} statt ${eur(f.cents)}. Verdiento rechnet jetzt mit dem neuen Betrag.`, `${eur(-b.hit.cents)} instead of ${eur(f.cents)}. Verdiento now counts with the new amount.`)); f.cents = -b.hit.cents; saveBook(); } });
    book.fixed.filter((f) => f.kind && f.kind !== "rent" && f.end && !f.ends).forEach((f) => { const e = C.ending(f, now); if (e.by && gap(now, e.by) <= 14) tell("bills", `end${f.id}${e.by}`, t(`Kündigungsfrist: ${f.name}`, `Notice deadline: ${f.name}`), t(`Bis ${long(e.by)} können Sie zum ${long(e.ends)} kündigen.`, `You can cancel until ${long(e.by)}, to end on ${long(e.ends)}.`)); });
    if (m.left < 0 && m.days) tell("budget", "short" + m.month, t("Das Geld wird knapp", "Money is getting tight"), t(`Bis ${long(m.to)} fehlen ${eur(-m.left)}.`, `You'll be short by ${eur(-m.left)} by ${long(m.to)}.`));
  }
  async function check() { if (ready()) watch(await model(thisMonth())); }
  function drawBell(fresh) { const n = notices.filter((x) => !x.read).length, name = n ? t(`Meldungen, ${n} neu`, `Notices, ${n} new`) : t("Meldungen", "Notices"); bell.hidden = !ready(); bell.classList.toggle("has", n > 0); $("b", bell).textContent = n > 9 ? "9+" : n || ""; bell.setAttribute("aria-label", name); bell.title = name; if (fresh && n) { bell.classList.remove("ring"); void bell.offsetWidth; bell.classList.add("ring"); } }
  function noticeView() {
    const l = el("ol", "note-list", ...notices.map((n) => el("li", n.read ? "" : "new", el("b", "", n.title), el("span", "amount", n.text), el("small", "", new Date(n.at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))))), tick = (k, g, e, after) => { const c = set(el("input"), { type: "checkbox", checked: !!book.tell[k] }); c.addEventListener("change", async () => { book.tell[k] = c.checked; if (after && c.checked && !(await after())) { book.tell[k] = c.checked = false; app().toast(t("Mitteilungen sind für Verdiento gesperrt. Erlauben Sie sie in den Einstellungen des Browsers oder Telefons.", "Notifications are blocked for Verdiento. Allow them in the browser's or phone's settings.")); } saveBook(); app().remind(); }); return el("label", "check", c, el("span", "", t(g, e))); };
    show(t("Meldungen", "Notices"), notices.length ? l : note(t("Noch keine Meldungen. Hier steht, wenn Lohn eingeht, eine Zahlung ansteht oder das Budget knapp wird.", "No notices yet. This is where you see when pay arrives, a payment is coming up or the budget runs low.")), el("section", "rep-part", el("h4", "", t("Was gemeldet wird", "What you're told about")), tick("pay", "Jede Zahlung und Erstattung, mit dem, was übrig ist", "Every payment and refund, with what's left"), tick("income", "Eingänge, Zahltage und Abweichungen", "Money arriving, paydays and differences"), tick("bills", "Feste Zahlungen, einen Tag vorher", "Regular payments a day before, notice deadlines and price rises"), tick("budget", "Budget bei 80 % und wenn es aufgebraucht ist", "Budget at 80% and when it's used up"), !DEMO && tick("system", "Auch als Mitteilung des Geräts", "Also as a notification on this device", allowSystem), !DEMO && tick("detail", "Dabei Namen und Beträge zeigen (auch auf dem Sperrbildschirm lesbar)", "Show names and amounts there (can be read on the locked screen too)"),
      note(native ? t("Zahltage und feste Zahlungen melden sich auch, wenn Verdiento geschlossen ist.", "Paydays and regular payments are announced even when Verdiento is closed.") : t("Im Browser erscheinen Mitteilungen, solange Verdiento geöffnet ist.", "In the browser, notifications appear while Verdiento is open.")), el("div", "btn-row", btn(t("Zahlungen automatisch eintragen", "Add payments automatically"), "ghost", autoView))));
    if (notices.some((n) => !n.read)) { notices.forEach((n) => { n.read = true; }); saveNotices(); redraw(); }
  }
  bell.addEventListener("click", noticeView);
  /* How payments get in by themselves. Apple shows neither apps nor websites the account of a German bank, but the phone can pass on each payment. */
  function autoView() {
    const steps = (...l) => el("ol", "steps", ...l.filter(Boolean).map(([g, e]) => el("li", "", t(g, e)))), part = (g, e, ...k) => el("section", "rep-part", el("h4", "", t(g, e)), ...k), link = `${location.origin}${location.pathname}#pay=`;
    const phone = [part("Mit Apple Pay an der Kasse", "Apple Pay in shops", steps(["Öffnen Sie auf dem iPhone die App „Kurzbefehle“, dann „Automation“ und „Neu“.", "On your iPhone, open the Shortcuts app, then Automation and New."], ["Wählen Sie „Wallet“ (früher „Transaktion“), Ihre Karten und „Sofort ausführen“.", "Choose Wallet (earlier: Transaction), your cards and Run Immediately."], ["Nehmen Sie die Aktion „Zahlung eintragen“ von Verdiento und setzen Sie Betrag und Händler aus der Kurzbefehl-Eingabe ein.", "Pick Verdiento's action “Add a payment” and fill in amount and merchant from the shortcut input."])),
      part("Online, mit Karte, Erstattungen und Eingänge", "Online, by card, refunds and money arriving", steps(["Schalten Sie in Ihrer Bank-App Mitteilungen für Umsätze ein.", "Turn on notifications for transactions in your bank's app."], ["Ab iOS 27: In „Kurzbefehle“ eine Automation „Mitteilung“ anlegen und Ihre Bank-App wählen.", "From iOS 27: create a Notification automation in Shortcuts and choose your bank's app."], ["Nehmen Sie die Aktion „Bank-Mitteilung eintragen“ von Verdiento und setzen Sie Titel und Text ein.", "Pick Verdiento's action “Add a bank notification” and fill in title and text."]))];
    const web = [note(t("Von selbst geht das mit der iPhone-App von Verdiento, weil nur Apps auf dem Telefon Zahlungen entgegennehmen können. Im Browser haben Sie diese Wege:", "Fully automatic needs Verdiento's iPhone app, because only apps on the phone can receive payments. In the browser you have these ways:")),
      part("iPhone: nach dem Bezahlen antippen", "iPhone: one tap after paying", steps(["Kurzbefehle, Automation, „Wallet“ (früher „Transaktion“), Karten wählen, „Sofort ausführen“.", "Shortcuts, Automation, Wallet (earlier: Transaction), choose your cards, Run Immediately."], ["Aktion „URLs öffnen“ mit diesem Link, dahinter Betrag, ein senkrechter Strich und Händler aus der Kurzbefehl-Eingabe:", "Action Open URLs with this link, followed by amount, a vertical bar and merchant from the shortcut input:"]), el("div", "secret", el("code", "", link + t("Betrag|Händler", "amount|merchant"))), el("div", "btn-row", btn(t("Link kopieren", "Copy the link"), "ghost", async () => { try { await navigator.clipboard.writeText(link); app().toast(t("Link kopiert.", "Link copied.")); } catch { app().toast(t("Kopieren hat nicht geklappt.", "Couldn't copy.")); } })), note(t("Verdiento öffnet sich dann mit der Zahlung, und Sie bestätigen sie mit einem Tippen.", "Verdiento then opens with the payment, and you confirm it with one tap."))),
      part("Jede Bank: Kontoauszug einlesen", "Any bank: read a statement", note(t("Einmal in der Woche genügt. Verdiento gleicht alles ab und zählt nichts doppelt.", "Once a week is enough. Verdiento compares everything and counts nothing twice.")), el("div", "btn-row", btn(t("Kontoauszug einlesen", "Read a bank statement"), "ghost", importStart)))];
    show(t("Zahlungen automatisch eintragen", "Add payments automatically"), ...(native ? phone : web), note(t("Alles bleibt auf Ihrem Gerät. Verdiento sieht weder Ihre Kartennummer noch Ihren Bankzugang. „Übrig“ ist gerechnet: Was Ihr Telefon nicht meldet, kommt mit dem nächsten Kontoauszug dazu.", "Everything stays on your device. Verdiento sees neither your card number nor your bank sign-in. What's left is worked out: anything your phone doesn't report is added with the next bank statement.")));
  }
  // For the phone app: it can announce regular payments while it's closed.
  function reminders() {
    if (!ready() || !book.tell.bills) return []; const out = [], now = Date.now(), open = detail(), say = (when, title, body) => { when.setHours(18, 0, 0, 0); if (when.getTime() > now) out.push({ at: when.toISOString(), title: open ? title : "Verdiento", body: open ? body : t(PLAIN.bills[0], PLAIN.bills[1]) }); };
    book.fixed.forEach((f) => {
      [0, 1].forEach((k) => { const on = C.dueIn(f, otherMonth(thisMonth(), k)); if (on) say(at(plus(on, -1)), t(`Morgen fällig: ${f.name}`, `Due tomorrow: ${f.name}`), t(`${eur(f.cents)} gehen von Ihrem Konto ab.`, `${eur(f.cents)} will leave your account.`)); });
      if (f.kind && f.kind !== "rent" && f.end && !f.ends) { const e = C.ending(f, today()); if (e.by) say(at(plus(e.by, -7)), t(`Kündigungsfrist: ${f.name}`, `Notice deadline: ${f.name}`), t(`Bis ${long(e.by)} können Sie zum ${long(e.ends)} kündigen.`, `You can cancel until ${long(e.by)}, to end on ${long(e.ends)}.`)); }
    });
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }

  /* ---------- protection ---------- */
  async function wipe(question) { if (!confirm(question)) return; const id = who; stop(); await forget(id).catch(() => {}); await start(); app().toast(t("Gelddaten gelöscht.", "Money data deleted.")); }
  // Everything only this device has, in one encrypted file: money data, payslips, tax details and invoices.
  const KEEP = ["tax", "invoices"];
  function backupForm() {
    show(t("Sicherung speichern", "Save a backup"), note(t("Eine verschlüsselte Datei mit Ihren Gelddaten, Abrechnungen, Steuerangaben und Rechnungen. Heben Sie sie auf, wo Sie möchten: Ohne das Passwort kann sie niemand lesen, auch Verdiento nicht.", "One encrypted file with your money data, payslips, tax details and invoices. Keep it wherever you like: without the password nobody can read it, Verdiento included.")), form([keepApart(), field(t("Passwort für die Datei", "Password for the file"), "a", "", { type: "password", autocomplete: "new-password", hint: t("mindestens 10 Zeichen", "at least 10 characters") }), field(t("Wiederholen", "Repeat it"), "b", "", { type: "password", autocomplete: "new-password" })], t("Sicherung speichern", "Save the backup"), async (x) => {
      if (x.a.value.length < 10) stop4(t("Nehmen Sie mindestens 10 Zeichen.", "Use at least 10 characters.")); if (x.a.value !== x.b.value) stop4(t("Die beiden Passwörter sind verschieden.", "The two passwords are different."));
      const extra = {}; KEEP.forEach((k) => { const v = app().store.get(`punchcard.${k}.${who}`); if (v) extra[k] = v; }); book.saved = today(); const file = await V.pack(x.a.value, { at: today(), book, slips, extra }); await saveBook();
      dialog.close(); redraw(); app().deliver(`verdiento-${t("sicherung", "backup")}-${today()}.json`, file, "application/json");
    }));
  }
  function restoreForm(text) {
    show(t("Sicherung einspielen", "Restore a backup"), note(t("Der Inhalt der Datei ersetzt die Gelddaten, Abrechnungen, Steuerangaben und Rechnungen auf diesem Gerät.", "The file's contents replace the money data, payslips, tax details and invoices on this device.")), form([keepApart(), field(t("Passwort der Datei", "The file's password"), "pass", "", { type: "password", autocomplete: "off", wide: true })], t("Einspielen", "Restore"), async (x) => {
      let d; try { d = await V.unpack(x.pass.value, text); } catch (e) { stop4(e.message === "file" ? t("Das ist keine Sicherung von Verdiento.", "That isn't a Verdiento backup.") : t("Das Passwort stimmt nicht, oder die Datei ist beschädigt.", "The password isn't right, or the file is damaged.")); }
      if (!d || !d.book || !Array.isArray(d.book.items) || !Array.isArray(d.slips)) stop4(t("Das ist keine Sicherung von Verdiento.", "That isn't a Verdiento backup."));
      const e = EMPTY(); book = { ...e, ...d.book, tell: { ...e.tell, ...(d.book.tell || {}), system: book.tell.system } }; slips = d.slips; await Promise.all([saveBook(), saveSlips()]); KEEP.forEach((k) => { if (d.extra && d.extra[k]) app().store.set(`punchcard.${k}.${who}`, d.extra[k]); });
      dialog.close(); redraw(); app().remind(); app().toast(t(`Sicherung vom ${long(d.at)} eingespielt.`, `Backup from ${long(d.at)} restored.`)); if (app().renew) app().renew();
    }));
  }
  async function protect() {
    const has = box.hasPassword(), touch = has && !DEMO && (await V.canPasskey()), li = (g, e) => el("li", "", t(g, e));
    show(t("Schutz Ihrer Gelddaten", "Protecting your money data"), el("ul", "rep-why", li("Verschlüsselt mit AES-256. Der Schlüssel liegt in Ihrem Browser und lässt sich dort nicht auslesen.", "Encrypted with AES-256. The key is in your browser and can't be read out of it."), li("Nur auf diesem Gerät: nicht auf dem Server, nicht auf Ihren anderen Geräten. Mit einer Sicherung nehmen Sie alles auf ein neues Gerät mit.", "On this device only: not on the server, not on your other devices. A backup takes everything to a new device."), li("Von Kontonummern aus Auszügen werden nur Anfang und Ende gespeichert, von Abrechnungen nur die Zahlen. Eine IBAN für QR-Codes steht nur da, wenn Sie sie selbst eintragen.", "Of the account numbers in statements only the beginning and end are kept, of payslips only the figures. An IBAN for QR codes is only there if you enter it yourself.")),
      !DEMO && el("section", "rep-part", el("h4", "", has ? t("Eigenes Passwort ist an", "Your own password is on") : t("Eigenes Passwort für die Gelddaten", "Your own password for the money data")), note(has ? t("Nach fünf Minuten ohne Eingabe, oder wenn Sie Verdiento eine Minute verlassen, wird es wieder gebraucht.", "It's needed again after five minutes without input, or when you leave Verdiento for a minute.") : t("Dann kann niemand diese Daten öffnen, auch nicht mit Ihrem entsperrten Gerät. Vergessen Sie es nicht: Ohne das Passwort sind die Daten verloren.", "Then nobody can open this data, even on your unlocked device. Don't forget it: without the password the data is lost.")),
        has ? el("div", "btn-row", btn(t("Jetzt sperren", "Lock now"), "ghost", () => { lock(); }), btn(t("Passwort entfernen", "Remove the password"), "ghost", async () => { await box.dropPassword(); redraw(); protect(); }), touch && box.hasPasskey() && btn(t("Ohne Fingerabdruck öffnen", "Stop opening by fingerprint"), "ghost", async () => { await box.dropPasskey(); protect(); })) : form([keepApart(), field(t("Neues Passwort", "New password"), "a", "", { type: "password", autocomplete: "new-password", hint: t("mindestens 10 Zeichen", "at least 10 characters") }), field(t("Wiederholen", "Repeat it"), "b", "", { type: "password", autocomplete: "new-password" })], t("Passwort einschalten", "Turn the password on"), async (x) => {
          if (x.a.value.length < 10) stop4(t("Nehmen Sie mindestens 10 Zeichen.", "Use at least 10 characters.")); if (x.a.value !== x.b.value) stop4(t("Die beiden Passwörter sind verschieden.", "The two passwords are different.")); await box.setPassword(x.a.value); touched = Date.now(); redraw(); protect(); app().toast(t("Ihre Gelddaten sind jetzt mit Ihrem Passwort verschlüsselt.", "Your money data is now encrypted with your password."));
        }), touch && !box.hasPasskey() && form([keepApart(), field(t("Ihr Passwort noch einmal", "Your password once more"), "pass", "", { type: "password", autocomplete: "current-password", wide: true, hint: t("Danach genügt Fingerabdruck, Gesicht oder PIN dieses Geräts. Der Schlüssel dafür liegt im Sicherheitschip.", "After that, this device's fingerprint, face or PIN is enough. The key for it is in the security chip.") })], t("Mit Fingerabdruck oder Gesicht öffnen", "Open by fingerprint or face"), async (x) => {
          try { await box.addPasskey(x.pass.value); } catch (e) { stop4(e.message === "password" ? t("Das Passwort stimmt nicht.", "That password isn't right.") : e.message === "noprf" ? t("Dieser Browser kann den Schlüssel nicht im Sicherheitschip ablegen. Ihr Passwort gilt weiter.", "This browser can't keep the key in the security chip. Your password still works.") : t("Nicht eingeschaltet. Ihr Passwort gilt weiter.", "Not turned on. Your password still works.")); }
          touched = Date.now(); protect(); app().toast(t("Eingeschaltet. Ihr Passwort gilt weiter.", "Turned on. Your password still works."));
        })), el("section", "rep-part", el("h4", "", t("Sicherung", "Backup")), note(book.saved ? t(`Zuletzt gesichert am ${long(book.saved)}.`, `Last saved on ${long(book.saved)}.`) : t("Noch keine Sicherung. Geht das Gerät verloren, sind die Gelddaten weg.", "No backup yet. If you lose this device, the money data is gone.")), el("div", "btn-row", btn(t("Sicherung speichern", "Save a backup"), "ghost", backupForm), !DEMO && picker(t("Sicherung einspielen", "Restore a backup"), ".json,application/json", "ghost", async (f) => { if (f.size > 40 * 1024 * 1024) return; restoreForm(await f.text()); }))),
      note(t("Die CSV-Datei ist nicht verschlüsselt. Wer sie öffnen kann, sieht Ihre Buchungen: Bewahren Sie sie sicher auf.", "The CSV file isn't encrypted. Anyone who can open it sees your entries, so keep it somewhere safe.")), el("div", "sheet-actions", btn(t("Alle Gelddaten löschen", "Delete all money data"), "danger", () => wipe(t("Alle Buchungen, festen Zahlungen und geprüften Abrechnungen auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.", "Delete all entries, regular payments and checked payslips on this device? This can't be undone."))), el("span", "spacer"), btn(t("Buchungen sichern (CSV)", "Save entries (CSV)"), "ghost", () => saveCsv([...book.items]))));
  }
  let touched = Date.now(), away = 0;
  function lock() { if (!ready() || !box.hasPassword() || !box.lock()) return; state = "locked"; book = EMPTY(); slips = []; notices = []; sig = ""; if (dialog.open) dialog.close(); render(); }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach((e) => addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (Date.now() - touched > 5 * 60000) lock(); }, 15000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) away = Date.now(); else { if (away && Date.now() - away > 60000) lock(); if (ready()) { redraw(); inbox(); } } });
  { const q = app().plugin && app().plugin("PaymentInbox"); if (q && q.addListener) q.addListener("payment", () => inbox()); }
  dialog.addEventListener("close", () => { if (!dialog.open) body.replaceChildren(); }); // it may have been opened again already
  const x = $("#moneyClose"); x.setAttribute("aria-label", t("Schließen", "Close")); x.addEventListener("click", () => dialog.close());
  // What plan.js builds with.
  const kit = { C, DEMO, native, app, t, de, locale, el, set, note, money, btn, show, field, amountField, amountOf, form, stop4, table, N, two, eur, euro, cent, signed, pct, num, iso, at, today, day, long, full, monthName, lastDay, otherMonth, thisMonth, plus, gap, uid, add, keyOf, same, nameCat, sym, cur, often, less, print, dialog, picker, ready, model, account, tell, redraw, saveBook, fixedEdit, protect, backupForm, balanceEdit, noticeView, book: () => book, slips: () => slips, box: () => box };
  window.PaydialMoney = { start, stop, render, forget, reminders, lock, readSlip, importLook, take, detail: () => ready() && detail(), kit };
})();
