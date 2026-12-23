/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Money: what comes in, what goes out and what is left, live.
   1. Spending: typed in, or read from the bank's statement file (bank.js). Pay comes from the shifts, after tax.
   2. Payslips: read on this device (payslip.js), compared line by line with Verdiento's calculation, and explained.
   3. Reports for a month or a payslip, on the screen, on paper or as a PDF.
   4. Notices: pay that arrived, bills due, a budget nearly used up.
   Everything here stays on this device, encrypted (vault.js). Nothing is sent, and no bank password is ever asked for.
   Texts are in both languages, so these panels are translate="no". */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const spend = $("#spend"), slipBox = $("#slips"), catBox = $("#cats"), dialog = $("#moneyDialog"), body = $("#moneyBody"), bell = $("#noticeBtn");
  if (!spend || !dialog || !window.PaydialVault) return;
  const V = window.PaydialVault, B = window.PaydialBank, P = window.PaydialSlip, DEMO = window.PaydialDemo, app = () => window.PaydialApp || {};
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
  const less = (n) => (n ? "−" : "") + euro(n || 0);
  const table = (heads, rows, cls = "") => { // numbers stand at the right; wide tables scroll inside their own frame
    const row = (cells, tag) => el("tr", "", ...cells.map((c, i) => { const x = el(tag, i && heads[i] && heads[i].num ? "num" : ""); x.append(...[].concat(c == null ? "" : c)); if (tag === "th") x.scope = "col"; return x; }));
    const tb = el("table", cls, el("thead", "", row(heads.map((h) => h.text ?? h), "th")), el("tbody", "", ...rows.map((r) => { const x = row(r.cells || r, "td"); if (r.cls) x.className = r.cls; return x; })));
    const box = el("div", "rep-table", tb); box.tabIndex = 0; box.setAttribute("role", "group"); box.setAttribute("aria-label", heads.map((h) => h.text ?? h).filter(Boolean).join(", ")); return box;
  };
  const N = (text) => ({ text, num: true }), two = (a, b) => el("span", "two", a, el("small", "", b));

  const CATS = { home: ["Wohnen", "Home"], food: ["Lebensmittel und Drogerie", "Groceries"], out: ["Essen gehen", "Eating out"], travel: ["Mobilität", "Transport"], deals: ["Verträge und Abos", "Contracts and subscriptions"], health: ["Gesundheit", "Health"], study: ["Studium und Bildung", "Study and training"], shop: ["Einkäufe", "Shopping"], fun: ["Freizeit und Reisen", "Free time and travel"], cash: ["Bargeld", "Cash"], other: ["Sonstiges", "Other"], own: ["Eigene Umbuchung", "Between my own accounts"] };
  const INS = { wage: ["Lohn", "Pay"], income: ["Andere Einnahme", "Other income"], own: CATS.own }, nameCat = (c) => { const x = CATS[c] || INS[c] || CATS.other; return t(x[0], x[1]); };
  const catOptions = (inn) => Object.keys(inn ? INS : CATS).map((k) => [k, nameCat(k)]);

  /* ---------- what is kept ---------- */
  const EMPTY = () => ({ items: [], fixed: [], budget: 0, rules: {}, gone: [], imports: [], tell: { income: true, bills: true, budget: true, system: false } });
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
    redraw(); check();
  }
  function stop() { run++; if (box) box.close(); box = null; who = ""; state = "closed"; book = EMPTY(); slips = []; notices = []; sig = ""; parts = null; if (dialog.open) dialog.close(); spend.hidden = slipBox.hidden = catBox.hidden = bell.hidden = true; spend.replaceChildren(); slipBox.replaceChildren(); catBox.replaceChildren(); $("#money").hidden = true; }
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
    const other = mine.filter((i) => i.cents > 0 && !taken.has(i.id)), out2 = mine.filter((i) => i.cents < 0), paidOnce = new Set();
    const bills = month < thisMonth() ? [] : book.fixed.map((f) => {
      const on = `${month}-${String(Math.min(f.day, +to.slice(8))).padStart(2, "0")}`, hit = out2.find((i) => !paidOnce.has(i.id) && Math.abs(-i.cents - f.cents) <= f.cents * .12 && (same(i.name, f.name) || (i.cat === f.cat && Math.abs(gap(i.date, on)) < 7)));
      if (hit) paidOnce.add(hit.id); return { ...f, on, hit, done: !!hit || on < now };
    }).sort((a, b) => a.on.localeCompare(b.on));
    const cats = {}; out2.forEach((i) => { cats[i.cat] = (cats[i.cat] || 0) - i.cents; }); bills.filter((b) => b.done && !b.hit).forEach((b) => { cats[b.cat] = (cats[b.cat] || 0) + b.cents; });
    const come = add(pays, (p) => p.cents) + add(invoices, (v) => v.cents) + add(other, (i) => i.cents), here = add(pays.filter((p) => p.here), (p) => p.cents) + add(invoices.filter((v) => v.here), (v) => v.cents) + add(other, (i) => i.cents);
    const spent = add(Object.values(cats), (c) => c), ahead = add(bills.filter((b) => !b.done), (b) => b.cents), days = month === thisMonth() ? gap(now, to) + 1 : 0;
    return { month, from, to, pays, invoices, other, items: out2, bills, cats, income: come, here, due: come - here, spent, ahead, left: come - spent - ahead, days, live: pays.some((p) => p.live) };
  }

  /* ---------- the panels ---------- */
  let sig = "", drawing = 0, parts = null;
  const redraw = () => { sig = ""; return render(); };
  async function render() {
    if (state === "closed" || !app().pays) return;
    $("#money").hidden = false; spend.hidden = false; slipBox.hidden = false; bell.hidden = !ready();
    if (!ready()) { closedPanels(); return; }
    const mine = ++drawing, m = await model(thisMonth()); if (mine !== drawing || !ready()) return;
    const s = JSON.stringify([m.month, today(), m.income, m.here, m.spent, m.ahead, m.live, book.budget, book.items.slice(-1), book.items.length, slips.map((x) => [x.id, x.state, x.fig.net]), notices.filter((n) => !n.read).length, box.hasPassword()]);
    if (s === sig) return; sig = s;
    if (!parts) build();
    drawSpend(m); drawSlips(); drawCats(m); drawBell(); watch(m);
  }
  function closedPanels() {
    if (sig === "shut " + state) return; sig = "shut " + state; parts = null; catBox.hidden = true;
    const head = (g, e, id) => el("div", "log-head", set(el("h3", "", t(g, e)), { id }));
    if (state === "none") {
      spend.replaceChildren(head("Ausgaben", "Spending", "spendTitle"), note(t("Dieser Browser kann nichts verschlüsselt auf dem Gerät ablegen (zum Beispiel im privaten Fenster). Ausgaben, Kontoauszüge und Abrechnungen bleiben deshalb aus.", "This browser can't keep anything encrypted on the device (in a private window, for example), so spending, statements and payslips stay off."))); slipBox.hidden = true; return;
    }
    const f = form([keepApart(), field(t("Passwort für Ihre Gelddaten", "Password for your money data"), "pass", "", { type: "password", autocomplete: "current-password", wide: true })], t("Öffnen", "Open"), async (x) => {
      if (!(await box.unlock(x.pass.value))) { await new Promise((r) => setTimeout(r, 600)); stop4(t("Das Passwort stimmt nicht.", "That password isn't right.")); }
      state = "open"; await load(); touched = Date.now(); redraw(); check();
    });
    spend.replaceChildren(head("Ausgaben und Abrechnungen", "Spending and payslips", "spendTitle"), note(t("Mit Ihrem Passwort verschlüsselt.", "Encrypted with your password.")), f, btn(t("Passwort vergessen", "Forgot the password"), "link", () => wipe(t("Ohne das Passwort kann niemand diese Daten öffnen, auch Verdiento nicht. Alles löschen und neu anfangen?", "Without the password nobody can open this data, Verdiento included. Delete all of it and start again?")))); slipBox.hidden = true;
  }
  function build() {
    parts = {}; const p = parts, line = (cls, g, e) => { const dd = el("dd", "amount"); return [el("dt", cls, t(g, e)), dd]; };
    p.title = set(el("h3"), { id: "spendTitle" }); p.left = el("b", "left amount"); p.say = el("p", "left-say"); p.bar = el("div", "left-bar", el("i", "s"), el("i", "a"), el("i", "l")); p.bar.setAttribute("aria-hidden", "true");
    const rows = [line("in", "Schon da", "Arrived"), line("due", "Kommt noch", "Still to come"), line("spent", "Ausgegeben", "Spent"), line("ahead", "Feste Zahlungen, die noch kommen", "Regular payments still to come")]; [p.here, p.due, p.spent, p.ahead] = rows.map((r) => r[1]);
    p.list = el("ol", "spend-list"); p.more = el("p", "spend-more"); p.budget = el("div", "spend-budget");
    const amount = set(amountField(`${t("Betrag", "Amount")} (${sym()})`, "amount", null, { placeholder: de ? "0,00" : "0.00" }), {}), what = field(t("Wofür?", "What for?"), "name", "", { maxLength: 60, autocomplete: "off", placeholder: t("zum Beispiel Bäcker", "for example bakery") });
    const quick = el("form", "spend-quick", amount, what, set(el("button", "btn primary", t("Eintragen", "Add")), { type: "submit" })), err = el("p", "error"); err.setAttribute("role", "alert"); quick.noValidate = true;
    quick.addEventListener("submit", (e) => {
      e.preventDefault(); const c = amountOf(quick.elements.amount.value), name = quick.elements.name.value.trim(); err.textContent = "";
      if (!c || c > 1e8) { err.textContent = t("Geben Sie einen Betrag ein, zum Beispiel 12,50.", "Enter an amount, for example 12.50."); quick.elements.amount.focus(); return; }
      const it = { id: uid(), date: today(), cents: -c, name, text: "" }; it.cat = guess(it); book.items.push(it); quick.reset(); saveBook(); redraw(); app().buzz();
      app().toast(t(`${eur(c)} eingetragen: ${nameCat(it.cat)}.`, `${eur(c)} added: ${nameCat(it.cat)}.`), { label: t("Ändern", "Change"), run: () => entry(it) });
    });
    spend.replaceChildren(el("div", "log-head", p.title, btn(t("Monatsbericht", "Month's report"), "ghost small", () => report(thisMonth()))), p.left, p.say, p.bar, el("dl", "left-rows", ...rows.flat()), p.budget, quick, err, p.list, p.more,
      el("div", "btn-row", btn(t("Kontoauszug einlesen", "Read a bank statement"), "ghost", importStart), btn(t("Feste Zahlungen", "Regular payments"), "ghost", fixedView), btn(t("Budget", "Budget"), "ghost", budgetView), btn(t("Schutz", "Protection"), "ghost", protect)));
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
    const whole = Math.max(1, m.income, m.spent + m.ahead); [["s", m.spent], ["a", m.ahead], ["l", Math.max(0, m.left)]].forEach(([c, v]) => $("." + c, p.bar).style.setProperty("flex-grow", (v / whole).toFixed(4)));
    p.here.textContent = eur(m.here); p.due.textContent = eur(m.due); p.spent.textContent = eur(m.spent); p.ahead.textContent = eur(m.ahead);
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
    const l = Object.entries(m.cats).sort((a, b) => b[1] - a[1]), top = l.length ? l[0][1] : 1; catBox.hidden = !l.length; if (!l.length) return;
    catBox.replaceChildren(el("div", "log-head", set(el("h3", "", t("Wohin das Geld geht", "Where the money goes")), { id: "catsTitle" })), el("ol", "cat-list", ...l.slice(0, 7).map(([c, v]) => { const bar = el("i"), b = el("button", "", el("span", "", nameCat(c)), money(v), bar); bar.style.setProperty("width", `${Math.max(1.5, (v / top) * 100).toFixed(1)}%`); b.type = "button"; b.addEventListener("click", () => allItems(c, m.month)); return el("li", "", b); })));
  }

  /* ---------- entries ---------- */
  function guess(it) {
    const own = book.rules[keyOf(it.name)]; if (own && (it.cents > 0 ? INS : CATS)[own]) return own;
    const k = B.kindOf(it); if (k !== "income" || !app().work) return k;
    const s = `${it.name} ${it.text || ""}`.toLowerCase(); return app().work().jobs.some((j) => keyOf(j.name).split(" ").some((w) => w.length > 3 && s.includes(w))) ? "wage" : k;
  }
  function entry(i) {
    const inn = i.cents > 0, fresh = !book.items.some((x) => x.id === i.id), kind = field(t("Art", "Kind"), "kind", inn ? "in" : "out", { options: [["out", t("Ausgabe", "Spending")], ["in", t("Einnahme", "Income")]] }), cat = field(t("Kategorie", "Category"), "cat", i.cat, { options: catOptions(inn) });
    $("select", kind).addEventListener("change", (e) => { const s = $("select", cat), k = e.target.value === "in"; s.textContent = ""; catOptions(k).forEach(([v, x]) => s.add(new Option(x, v))); s.value = k ? "income" : "other"; });
    show(fresh ? t("Neue Buchung", "New entry") : t("Buchung", "Entry"), i.text && note(i.text), form([amountField(`${t("Betrag", "Amount")} (${sym()})`, "amount", Math.abs(i.cents) || null, { required: true }), field(t("Name", "Name"), "name", i.name, { maxLength: 80 }), kind, cat, field(t("Datum", "Date"), "date", i.date, { type: "date", max: today() })], t("Speichern", "Save"), async (x) => {
      const c = amountOf(x.amount.value); if (!c || c > 1e8) stop4(t("Geben Sie einen Betrag ein, zum Beispiel 12,50.", "Enter an amount, for example 12.50.")); if (!B.day(x.date.value)) stop4(t("Wählen Sie ein Datum.", "Choose a date."));
      const n = { ...i, cents: x.kind.value === "in" ? c : -c, name: x.name.value.trim(), date: x.date.value, cat: x.cat.value }, k = keyOf(n.name);
      // A corrected category counts for the same shop from now on, and for its earlier bookings.
      if (k && n.cat !== i.cat) { book.rules[k] = n.cat; book.items.forEach((o) => { if (o.id !== i.id && keyOf(o.name) === k && o.cat === i.cat && (o.cents > 0) === (n.cents > 0)) o.cat = n.cat; }); }
      const w = book.items.findIndex((o) => o.id === i.id); if (w < 0) book.items.push(n); else book.items[w] = n; await saveBook(); dialog.close(); redraw();
    }, !fresh && btn(t("Löschen", "Delete"), "danger", async () => { book.items = book.items.filter((o) => o.id !== i.id); if (i.mark) book.gone.push(i.mark); await saveBook(); dialog.close(); redraw(); app().toast(t("Buchung gelöscht.", "Entry deleted."), { label: t("Rückgängig", "Undo"), run: () => { book.items.push(i); book.gone = book.gone.filter((m) => m !== i.mark); saveBook(); redraw(); } }); })));
  }
  function allItems(cat, month = "") {
    const hold = el("div"), months = [...new Set(book.items.map((i) => i.date.slice(0, 7)))].sort().reverse();
    const pick = field(t("Monat", "Month"), "m", month, { options: [["", t("Alle Monate", "All months")], ...months.map((m) => [m, monthName(m)])] }), kind = field(t("Kategorie", "Category"), "c", cat, { options: [["", t("Alle", "All")], ...[...new Set(book.items.map((i) => i.cat))].map((c) => [c, nameCat(c)])] });
    const list = () => book.items.filter((i) => (!$("select", pick).value || i.date.startsWith($("select", pick).value)) && (!$("select", kind).value || i.cat === $("select", kind).value)).sort((a, b) => b.date.localeCompare(a.date));
    let shown = 60; const draw = () => { const l = list(); hold.replaceChildren(el("ol", "spend-list", ...l.slice(0, shown).map(itemRow)), l.length > shown ? btn(t("Mehr zeigen", "Show more"), "ghost", () => { shown += 200; draw(); }) : l.length ? "" : note(t("Hier ist nichts.", "Nothing here."))); };
    [pick, kind].forEach((f) => $("select", f).addEventListener("change", () => { shown = 60; draw(); })); draw();
    show(t("Alle Buchungen", "All entries"), el("div", "inv-grid", pick, kind), hold, el("div", "btn-row", btn(t("Neue Buchung", "New entry"), "ghost", () => entry({ id: uid(), date: today(), cents: 0, name: "", text: "", cat: "other" })), btn(t("Als Tabelle sichern (CSV)", "Save as a table (CSV)"), "ghost", () => saveCsv(list()))));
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
    show(t("Das steht im Auszug", "What the statement says"), el("p", "", t(`${fresh.length} neue Buchungen vom ${long(from)} bis ${long(to)}. `, `${fresh.length} new bookings from ${long(from)} to ${long(to)}. `), more.join(" ")), el("dl", "left-rows", el("dt", "", t("Einnahmen", "Income")), money(add(inn, (i) => i.cents), "dd"), el("dt", "", t("Ausgaben", "Spending")), money(-add(out, (i) => i.cents), "dd")),
      el("ol", "spend-list plain", ...fresh.slice(-200).reverse().slice(0, 8).map((i) => el("li", "", el("div", "inv-row", el("span", "inv-no", el("b", "", i.name || nameCat(i.cat)), el("small", "", `${day(i.date)}, ${nameCat(i.cat)}`)), el("span", ""), el("b", "amount" + (i.cents > 0 ? " plus" : ""), signed(i.cents)))))), fresh.length > 8 && note(t(`und ${fresh.length - 8} weitere`, `and ${fresh.length - 8} more`)),
      el("div", "sheet-actions", btn(t("Andere Datei", "Another file"), "ghost", importStart), el("span", "spacer"), btn(fresh.length ? t("Übernehmen", "Take them over") : t("Fertig", "Done"), "primary", async (e) => { e.target.disabled = true; await importTake(fresh, from, to, got.kind); })));
  }
  async function importTake(fresh, from, to, kind) {
    // Typed in by hand first, now on the statement as well: one entry, with the bank's date.
    let merged = 0; const hand = new Set();
    fresh.forEach((i) => { const h = book.items.find((o) => !o.mark && !hand.has(o.id) && o.cents === i.cents && gap(o.date, i.date) >= -1 && gap(o.date, i.date) <= 5); if (h) { hand.add(h.id); merged++; if (h.name) { i.text = [i.name, i.text].filter(Boolean).join(", ").slice(0, 140); i.name = h.name; } i.cat = h.cat; } });
    book.items = book.items.filter((o) => !hand.has(o.id)).concat(fresh).sort((a, b) => a.date.localeCompare(b.date)); book.imports = [...book.imports, { at: today(), from, to, kind, n: fresh.length }].slice(-40); await saveBook();
    const pays = await app().pays(plus(from, -10), plus(to, 6)), { out } = arrivals(pays), rows = [], since = plus(today(), -14);
    pays.forEach((p) => {
      const g = out.get(p.jobId + p.start); if (!g || !fresh.some((i) => i.id === g.id)) return; const off = g.cents - cent(p.net), ok = Math.abs(off) <= Math.max(200, cent(p.net) * .02);
      rows.push([p.name, day(g.date), money(g.cents, "span"), ok ? t("wie berechnet", "as calculated") : el("span", "", signed(off), t(" zur Berechnung", " to the calculation"))]);
      if (g.date >= since) tell("income", "pay" + p.jobId + p.start, t(`Lohn von ${p.name} ist da`, `Pay from ${p.name} has arrived`), ok ? t(`${eur(g.cents)}, wie berechnet.`, `${eur(g.cents)}, as calculated.`) : t(`${eur(g.cents)}, berechnet waren ${euro(p.net)}. Prüfen Sie die Abrechnung.`, `${eur(g.cents)}, calculated were ${euro(p.net)}. Check the payslip.`));
      if (g.cat !== "wage") { g.cat = "wage"; saveBook(); }
    });
    const waged = new Set([...out.values()].map((g) => g.id)); fresh.filter((i) => i.cents > 0 && i.cat !== "own" && !waged.has(i.id) && i.date >= since).slice(-5).forEach((i) => tell("income", "in" + i.mark, t("Geld eingegangen", "Money has arrived"), t(`${eur(i.cents)} von ${i.name || "unbekannt"} am ${long(i.date)}.`, `${eur(i.cents)} from ${i.name || "unknown"} on ${long(i.date)}.`)));
    const bills = B.regular(book.items, today()).filter((r) => !book.fixed.some((f) => same(f.name, r.name) || (f.cat === r.cat && Math.abs(f.cents - r.cents) <= f.cents * .12))), picks = el("ul", "inv-pick");
    bills.forEach((r, n) => { const c = set(el("input"), { type: "checkbox", checked: true, value: n }); picks.append(el("li", "", el("label", "", c, el("span", "", r.name, el("small", "", t(` um den ${r.day}.`, ` around day ${r.day}`))), money(r.cents)))); });
    redraw();
    show(t("Übernommen", "Taken over"), el("p", "", t(`${fresh.length} Buchungen sind da.`, `${fresh.length} bookings are in.`) + (merged ? t(` ${merged} hatten Sie schon von Hand eingetragen; sie zählen einmal.`, ` You had typed in ${merged} already; they count once.`) : "")),
      rows.length && el("section", "rep-part", el("h4", "", t("Ihr Lohn", "Your pay")), table([t("Job", "Job"), t("Eingang", "Arrived"), N(t("Betrag", "Amount")), t("Vergleich", "Comparison")], rows)),
      bills.length && el("section", "rep-part", el("h4", "", t("Kommt jeden Monat wieder", "Comes back every month")), note(t("Als feste Zahlung vorgemerkt, wird der Betrag schon vor der Abbuchung vom verfügbaren Geld abgezogen.", "As a regular payment, the amount is taken off your available money before it's collected.")), picks),
      el("div", "sheet-actions", el("span", "spacer"), btn(t("Fertig", "Done"), "primary", async () => { const on = [...picks.querySelectorAll("input:checked")].map((c) => bills[+c.value]); if (on.length) { book.fixed.push(...on.map((r) => ({ id: uid(), name: r.name, cents: r.cents, cat: r.cat, day: r.day }))); await saveBook(); redraw(); app().remind(); } dialog.close(); })));
  }

  /* ---------- regular payments and the budget ---------- */
  function fixedView() {
    const list = el("ol", "spend-list", ...[...book.fixed].sort((a, b) => a.day - b.day).map((f) => { const b = el("button", "inv-row", el("span", "inv-no", el("b", "", f.name), el("small", "", t(`am ${f.day}. des Monats, ${nameCat(f.cat)}`, `on day ${f.day} of the month, ${nameCat(f.cat)}`))), el("span", ""), money(f.cents)); b.type = "button"; b.addEventListener("click", () => fixedEdit(f)); return el("li", "", b); }));
    show(t("Feste Zahlungen", "Regular payments"), note(t("Miete, Handy, Fahrkarte: Was jeden Monat abgeht, wird schon vorher vom verfügbaren Geld abgezogen.", "Rent, phone, travel pass: what goes out every month is taken off your available money in advance.")), book.fixed.length ? list : "", book.fixed.length > 1 && el("dl", "left-rows", el("dt", "", t("Zusammen im Monat", "Together a month")), money(add(book.fixed, (f) => f.cents), "dd")), el("div", "btn-row", btn(t("Zahlung hinzufügen", "Add a payment"), "primary", () => fixedEdit(null))));
  }
  function fixedEdit(f) {
    show(f ? t("Feste Zahlung ändern", "Edit regular payment") : t("Neue feste Zahlung", "New regular payment"), form([field(t("Name", "Name"), "name", f && f.name, { maxLength: 60, required: true, placeholder: t("zum Beispiel Miete", "for example rent") }), amountField(`${t("Betrag im Monat", "Amount a month")} (${sym()})`, "amount", f && f.cents), field(t("Tag im Monat", "Day of the month"), "day", f ? f.day : 1, { type: "number", min: 1, max: 31, inputMode: "numeric" }), field(t("Kategorie", "Category"), "cat", f ? f.cat : "home", { options: catOptions(false).filter(([k]) => k !== "own") })], t("Speichern", "Save"), async (x) => {
      const c = amountOf(x.amount.value), d = Number(x.day.value), name = x.name.value.trim(); if (!name) stop4(t("Geben Sie einen Namen ein.", "Enter a name.")); if (!c || c > 1e8) stop4(t("Geben Sie einen Betrag ein.", "Enter an amount.")); if (!(Number.isInteger(d) && d >= 1 && d <= 31)) stop4(t("Der Tag liegt zwischen 1 und 31.", "The day is between 1 and 31."));
      const n = { id: f ? f.id : uid(), name, cents: c, day: d, cat: x.cat.value }; book.fixed = book.fixed.filter((o) => o.id !== n.id).concat(n); await saveBook(); redraw(); app().remind(); fixedView();
    }, f && btn(t("Löschen", "Delete"), "danger", async () => { book.fixed = book.fixed.filter((o) => o.id !== f.id); await saveBook(); redraw(); app().remind(); fixedView(); })));
  }
  function budgetView() {
    show(t("Budget für den Monat", "Budget for the month"), form([amountField(`${t("So viel möchten Sie höchstens ausgeben", "The most you want to spend")} (${sym()})`, "amount", book.budget || null, { wide: true, hint: t("Verdiento meldet sich bei 80 % und wenn es aufgebraucht ist.", "Verdiento tells you at 80% and when it's used up.") })], t("Speichern", "Save"), async (x) => { const c = amountOf(x.amount.value); if (!c || c > 1e8) stop4(t("Geben Sie einen Betrag ein.", "Enter an amount.")); book.budget = c; await saveBook(); dialog.close(); redraw(); }, book.budget && btn(t("Ohne Budget", "No budget"), "ghost", async () => { book.budget = 0; await saveBook(); dialog.close(); redraw(); })));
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
    const sure = fig.adds ? t("Gelesen, und die Summe geht auf. Vergleichen Sie kurz mit Ihrer Abrechnung.", "Read, and the sum adds up. Compare briefly with your payslip.") : fig.gross > 0 ? t("Gelesen, aber die Abzüge ergeben nicht genau das Netto. Bitte prüfen Sie jede Zahl.", "Read, but the deductions don't lead exactly to the net pay. Please check every number.") : "";
    show(t("Zahlen der Abrechnung", "The payslip's numbers"), say && set(el("p", "error", say), { role: "alert" }), fromFile && sure && el("p", fig.adds ? "ok-line" : "small-print", sure), form([
      field(t("Job", "Job"), "job", old ? old.jobId : whichJob(fig, jobs), { options: jobs.map((j) => [j.id, j.name]) }), field(t("Abrechnung für", "Payslip for"), "month", fig.month || otherMonth(thisMonth(), today().slice(8) > "20" ? 0 : -1), { options: months.map((m) => [m, monthName(m)]) }),
      amountField(`${t("Brutto", "Gross")} (${sym()})`, "gross", c("gross"), { hint: t("oft „Gesamtbrutto“", "often “Gesamtbrutto”") }), field(t("Bezahlte Stunden", "Hours paid"), "hours", fig.hours == null ? "" : String(fig.hours).replace(".", de ? "," : "."), { inputMode: "decimal", autocomplete: "off", hint: t("wenn sie draufstehen", "if they're on it") }),
      ...P.LINES.map((k) => amountField(`${nameLine(k)} (${sym()})`, k, c(k))), amountField(`${t("Netto", "Net")} (${sym()})`, "net", c("net"), { hint: t("„Nettoverdienst“, vor weiteren Abzügen", "“Nettoverdienst”, before other deductions") }), amountField(`${t("Ausgezahlt", "Paid out")} (${sym()})`, "payout", c("payout")),
      field(t("Steuerklasse", "Tax class"), "taxClass", fig.taxClass || "", { options: [["", t("steht nicht drauf", "not on it")], ...ROMAN.map((r, i) => [i + 1, r])] }),
    ], t("Prüfen", "Check"), async (x) => {
      const f = { month: x.month.value }; for (const k of ["gross", ...P.LINES, "net", "payout"]) { const v = x[k].value.trim(); if (!v) continue; const a = amountOf(v); if (a == null) stop4(t(`„${v}“ ist kein Betrag.`, `“${v}” isn't an amount.`)); f[k] = a / 100; }
      if (!(f.gross > 0)) stop4(t("Das Brutto fehlt.", "The gross pay is missing.")); if (f.net == null && f.payout != null) f.net = f.payout; if (f.net == null) stop4(t("Das Netto fehlt.", "The net pay is missing.")); if (f.net > f.gross) stop4(t("Das Netto kann nicht höher als das Brutto sein.", "The net pay can't be higher than the gross pay."));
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
    const less = a.appliedRules === "midi" || (a.appliedRules === "student" && base < i.gross), on = less ? t(`${euro(base)} (im Midijob zählt weniger als Ihr Brutto, § 20a SGB IV)`, `${euro(base)} (in a midijob less than your gross counts, § 20a SGB IV)`) : euro(Math.min(i.gross, k === "health" || k === "care" ? si.health.ceilingMonthly : si.pension.ceilingMonthly));
    const none = mini ? t("Im Minijob fällt sie für Sie nicht an.", "In a minijob you don't pay it.") : a.appliedRules === "student" ? t("Als Werkstudent zahlen Sie sie nicht über den Job.", "As a working student you don't pay it through the job.") : t("In Ihrem Fall fällt nichts an.", "Nothing is due in your case.");
    return {
      wageTax: [t("Eine Vorauszahlung auf Ihre Einkommensteuer. Zu viel Gezahltes gibt es mit der Steuererklärung zurück.", "An advance payment of your income tax. If it was too much, you get it back with your tax return."), mini ? t("Im Minijob zahlt der Arbeitgeber sie in der Regel pauschal.", "In a minijob the employer normally pays it as a flat rate.") : t(`Steuerklasse ${ROMAN[i.taxClass - 1]}. Auf das Jahr gerechnet bleiben nach den Freibeträgen ${euro(d.taxableIncomeYearly)} zu versteuern; ein Zwölftel der Steuer darauf sind ${euro(a.monthly.wageTax)}.`, `Tax class ${ROMAN[i.taxClass - 1]}. Over the year, ${euro(d.taxableIncomeYearly)} is taxable after allowances; one twelfth of the tax on it is ${euro(a.monthly.wageTax)}.`)],
      solidarity: [t("Ein Zuschlag zur Lohnsteuer, den nur höhere Einkommen zahlen.", "A surcharge on wage tax that only higher incomes pay."), t(`Bis ${euro(r.rates.solidarity.threshold)} Lohnsteuer im Jahr fällt er nicht an, darüber steigt er auf ${pct(r.rates.solidarity.rate)} der Lohnsteuer (Steuerklasse III: doppelte Grenze).`, `Up to ${euro(r.rates.solidarity.threshold)} of wage tax a year there is none; above that it rises to ${pct(r.rates.solidarity.rate)} of the wage tax (class III: twice the limit).`)],
      church: [t("Nur für Mitglieder einer Kirche, die Steuern erhebt.", "Only for members of a church that levies tax."), i.church && !mini ? t(`${pct(d.churchRate)} der Lohnsteuer in ${r.rates.states[i.state]}.`, `${pct(d.churchRate)} of the wage tax in ${r.rates.states[i.state]}.`) : t("Laut Ihren Einstellungen sind Sie kein Mitglied.", "According to your settings you're not a member.")],
      health: [t("Ihr Anteil an der gesetzlichen Krankenversicherung. Der Arbeitgeber zahlt dieselbe Hälfte.", "Your share of public health insurance. Your employer pays the same half."), half ? t(`${pct(si.health.rate)} allgemeiner Beitrag und ${pct(i.healthAdditionalRate, 2)} Zusatzbeitrag Ihrer Krankenkasse, geteilt durch zwei: ${pct(half, 3)} von ${on}.`, `${pct(si.health.rate)} general rate plus your insurer's extra rate of ${pct(i.healthAdditionalRate, 2)}, divided by two: ${pct(half, 3)} of ${on}.`) : none],
      care: [t("Für die Pflege im Alter und bei Krankheit.", "For care in old age and illness."), half ? t(`Ihr Satz ist ${pct(half, 2)} von ${on}. ${i.children === 0 && i.age >= si.care.childlessSurchargeFromAge ? `Darin sind ${pct(si.care.childlessSurcharge)} Zuschlag für Kinderlose ab ${si.care.childlessSurchargeFromAge} Jahren.` : i.childrenUnder25 >= si.care.discountFromChild ? "Darin ist der Abschlag für mehrere Kinder." : "Ohne Zuschlag für Kinderlose."}`, `Your rate is ${pct(half, 2)} of ${on}. ${i.children === 0 && i.age >= si.care.childlessSurchargeFromAge ? `It includes the ${pct(si.care.childlessSurcharge)} surcharge for people without children from age ${si.care.childlessSurchargeFromAge}.` : i.childrenUnder25 >= si.care.discountFromChild ? "It includes the discount for several children." : "Without the surcharge for people without children."}`) : none],
      pension: [t("Zählt für Ihre spätere Rente.", "Counts towards your later pension."), mini ? (half ? t(`Im Minijob zahlen Sie ${pct(half)}, der Arbeitgeber 15 %. Davon können Sie sich befreien lassen.`, `In a minijob you pay ${pct(half)} and your employer 15%. You can opt out of your part.`) : t("Sie haben sich davon befreien lassen.", "You've opted out of it.")) : half ? t(`${pct(si.pension.rate)}, geteilt mit dem Arbeitgeber: ${pct(half)} von ${on}.`, `${pct(si.pension.rate)}, shared with your employer: ${pct(half)} of ${on}.`) : none],
      unemployment: [t("Sichert Arbeitslosengeld, wenn Sie Ihre Stelle verlieren.", "Pays unemployment benefit if you lose your job."), half ? t(`${pct(si.unemployment.rate)}, geteilt mit dem Arbeitgeber: ${pct(half)} von ${on}.`, `${pct(si.unemployment.rate)}, shared with your employer: ${pct(half)} of ${on}.`) : none],
    }[k];
  }
  function reasonText(x) {
    const yes = (v) => (v ? t("ja", "yes") : t("nein", "no"));
    return { taxClass: () => t(`Ihr Arbeitgeber rechnet mit Steuerklasse ${ROMAN[x.slip - 1]}, Verdiento mit ${ROMAN[x.app - 1]}.`, `Your employer uses tax class ${ROMAN[x.slip - 1]}, Verdiento uses ${ROMAN[x.app - 1]}.`), church: () => t(`Kirchensteuer: laut Abrechnung ${yes(x.slip)}, laut Ihren Einstellungen ${yes(x.app)}.`, `Church tax: ${yes(x.slip)} on the payslip, ${yes(x.app)} in your settings.`),
      extraRate: () => t(`Ihre Krankenkasse nimmt ${pct(x.slip, 2)} Zusatzbeitrag, Verdiento rechnet mit ${pct(x.app, 2)}.`, `Your health insurer charges an extra rate of ${pct(x.slip, 2)}, Verdiento uses ${pct(x.app, 2)}.`), children: () => t(`Der Beitrag zur Pflegeversicherung passt zu ${x.slip ? (x.slip === 1 ? "einem Kind" : `${x.slip} Kindern`) : "Kinderlosen ab 23 Jahren"}, in Ihren Einstellungen ${x.app === 1 ? "steht" : "stehen"} ${x.app}.`, `The care insurance fits ${x.slip ? (x.slip === 1 ? "one child" : `${x.slip} children`) : "someone from age 23 without children"}; your settings say ${x.app}.`),
      category: () => t(`Die Abzüge passen zu: ${KIND[x.slip][0]}. In Verdiento steht: ${KIND[x.app][0]}.`, `The deductions fit: ${KIND[x.slip][1]}. Verdiento has: ${KIND[x.app][1]}.`), optOut: () => (x.slip ? t("Sie sind im Minijob von der Rentenversicherung befreit. Verdiento rechnet noch mit dem Beitrag.", "You've opted out of pension insurance in your minijob. Verdiento still counts the contribution.") : t("Vom Minijob geht ein Rentenbeitrag ab. In Verdiento steht, dass Sie davon befreit sind.", "Your minijob pays a pension contribution. Verdiento says you've opted out.")) }[x.key]();
  }
  async function slipReport(s, isNew = false) {
    const r = await judge(s), f = s.fig, rep = el("article", "rep"), part = (title, ...k) => { const x = el("section", "rep-part", el("h4", "", title), ...k.filter(Boolean)); rep.append(x); return x; }, good = s.state === "ok", bad = r.lines.filter((l) => !l.ok);
    const heads = [], hours = r.own && !r.grossOk;
    if (good) heads.push(t("Die Abrechnung stimmt mit Verdiento überein.", "The payslip matches Verdiento."));
    else { if (hours) heads.push(r.grossDiff < 0 ? t(`Auf der Abrechnung stehen ${euro(-r.grossDiff)} brutto weniger als in Ihren Schichten.`, `The payslip shows ${euro(-r.grossDiff)} less gross than your shifts.`) : t(`Auf der Abrechnung stehen ${euro(r.grossDiff)} brutto mehr als in Ihren Schichten.`, `The payslip shows ${euro(r.grossDiff)} more gross than your shifts.`)); if (bad.length) heads.push(bad.length === 1 ? t("Ein Abzug weicht ab.", "One deduction differs.") : t(`${bad.length} Abzüge weichen ab.`, `${bad.length} deductions differ.`)); if (Math.abs(r.other) >= .02) heads.push(t("Es gibt Abzüge, die weder Steuer noch Versicherung sind.", "There are deductions that are neither tax nor insurance.")); if (r.ok === null) heads.push(t("Nur die Summen sind geprüft, weil Steuer und Versicherung ausgeschaltet sind.", "Only the sums are checked, because tax and insurance are turned off.")); }
    rep.append(el("header", "rep-head", el("div", "", el("h3", "", t("Prüfung der Gehaltsabrechnung", "Payslip check")), el("p", "", `${s.name}, ${monthName(f.month)}`)), el("p", "rep-made", t(`Erstellt am ${full(today())} mit Verdiento`, `Made on ${full(today())} with Verdiento`))), el("p", `rep-verdict ${good ? "good" : s.state === "sums" ? "" : "bad"}`, el("span", "", good ? "✓" : "!"), el("span", "", heads.join(" "))),
      el("dl", "rep-three", ...[[t("Brutto", "Gross"), f.gross], [t("Abzüge", "Deductions"), f.gross - f.net], [t("Netto", "Net"), f.net]].map(([a, b]) => el("div", "", el("dt", "", a), money(cent(b), "dd")))));
    if (r.own) {
      const rows = [[t("Brutto", "Gross"), euro(f.gross), euro(r.own.gross), diffCell(r.grossDiff, r.grossOk)]]; if (f.hours) rows.push([t("Stunden", "Hours"), num(f.hours), num(r.own.hours), Math.abs(r.hoursDiff) < .05 ? okCell() : el("span", "off", `${r.hoursDiff > 0 ? "+" : "−"}${num(Math.abs(r.hoursDiff))}`)]);
      part(t("Arbeitszeit und Brutto", "Hours and gross pay"), note(t(`Verglichen mit Ihren ${r.own.shifts} Schichten vom ${long(r.per.start)} bis ${long(r.per.end)}.`, `Compared with your ${r.own.shifts} shifts from ${long(r.per.start)} to ${long(r.per.end)}.`)), table(["", N(t("Abrechnung", "Payslip")), N("Verdiento"), N(t("Unterschied", "Difference"))], rows), hours && shiftHint(r));
    } else if (r.per) part(t("Arbeitszeit und Brutto", "Hours and gross pay"), note(t(`Für ${long(r.per.start)} bis ${long(r.per.end)} sind in Verdiento keine Schichten eingetragen. Stunden und Brutto lassen sich deshalb nicht vergleichen.`, `There are no shifts in Verdiento for ${long(r.per.start)} to ${long(r.per.end)}, so hours and gross can't be compared.`)));
    const lines = r.lines.length ? r.lines : P.LINES.map((k) => ({ key: k, slip: Number(f[k]) || 0, app: null }));
    part(t("Vom Brutto zum Netto", "From gross to net"), r.lines.length && note(t("Verdiento hat die Abzüge mit dem Brutto der Abrechnung und Ihren Angaben neu berechnet.", "Verdiento worked out the deductions again, using the payslip's gross and your details.")), table(["", N(t("Abrechnung", "Payslip")), ...(r.lines.length ? [N("Verdiento"), N(t("Unterschied", "Difference"))] : [])], [
      { cls: "strong", cells: [nameLine("gross"), euro(f.gross), ...(r.lines.length ? [euro(f.gross), ""] : [])] }, ...lines.filter((l) => l.slip || l.app).map((l) => ({ cells: [nameLine(l.key), less(l.slip), ...(r.lines.length ? [less(l.app), diffCell(l.diff, l.ok)] : [])] })),
      ...(Math.abs(r.other) >= .02 ? [{ cells: [t("Weitere Abzüge", "Other deductions"), r.other > 0 ? "−" + euro(r.other) : "+" + euro(-r.other), ...(r.lines.length ? [euro(0), el("span", "off", signed(cent(-r.other)))] : [])] }] : []),
      { cls: "sum", cells: [nameLine("net"), euro(f.net), ...(r.lines.length ? [euro(r.calc.monthly.net), diffCell(r.net.diff, r.net.ok)] : [])] }, ...(f.payout != null && Math.abs(f.payout - f.net) > .01 ? [{ cells: [t("Ausgezahlt", "Paid out"), euro(f.payout), ...(r.lines.length ? ["", ""] : [])] }] : [])]));
    if (r.calc && !r.ok) {
      const x = part(t("Woran es liegt", "Why they differ")), l = el("ul", "rep-why", ...r.reasons.map((q) => el("li", "", reasonText(q)))); if (r.reasons.length) x.append(l);
      const usable = r.reasons.filter((q) => !(q.key === "taxClass" && q.slip > 5));
      if (r.reasons.solved) x.append(note(t("Damit ist jeder Unterschied bei den Abzügen erklärt.", "That explains every difference in the deductions."))); else x.append(note(t("Keine Einstellung erklärt den Unterschied ganz. Häufige Gründe: eine Einmalzahlung wie Weihnachtsgeld, eine Nachzahlung aus einem anderen Monat, ein eingetragener Freibetrag, eine Betriebsrente oder ein Sachbezug. Findet sich nichts davon auf der Abrechnung, fragen Sie im Lohnbüro nach.", "No setting explains the difference completely. Common reasons: a one-off payment such as a Christmas bonus, back pay from another month, a registered tax allowance, a company pension or a benefit in kind. If none of these is on the payslip, ask your payroll office.")));
      if (usable.length) x.append(el("div", "btn-row no-print", btn(t("In meine Einstellungen übernehmen", "Use this in my settings"), "primary small", async () => { await app().takeFromSlip(s.jobId, usable); app().toast(t("Übernommen. Ihre Zahltage rechnen jetzt genauso.", "Done. Your paydays now use the same.")); slipReport(s); })));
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
    if (r.own && !r.grossOk) l.push(`- Brutto: abgerechnet ${d(s.fig.gross)}, nach meinen Aufzeichnungen ${d(r.own.gross)} (${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(r.own.hours)} Stunden vom ${dd(r.per.start)} bis ${dd(r.per.end)}).`);
    r.lines.filter((x) => !x.ok).forEach((x) => l.push(`- ${LINE[x.key][0]}: abgezogen ${d(x.slip)}, nach meiner Rechnung ${d(x.app)}.`)); if (r.other >= .02) l.push(`- Weitere Abzüge von ${d(r.other)}, die ich nicht zuordnen kann.`);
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
    notices = [{ key, at: Date.now(), kind, title, text }, ...notices].slice(0, 60); saveNotices(); drawBell(true); if (book.tell.system && !quiet && !DEMO) system(title, text, key);
  }
  async function system(title, text, key) {
    const hide = document.body.classList.contains("hide-amounts"), o = { body: hide ? t("Öffnen Sie Verdiento für die Einzelheiten.", "Open Verdiento for the details.") : text, tag: key, icon: "icons/icon-192.png", lang: de ? "de" : "en" };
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
    if (m.left < 0 && m.days) tell("budget", "short" + m.month, t("Das Geld wird knapp", "Money is getting tight"), t(`Bis ${long(m.to)} fehlen ${eur(-m.left)}.`, `You'll be short by ${eur(-m.left)} by ${long(m.to)}.`));
  }
  async function check() { if (ready()) watch(await model(thisMonth())); }
  function drawBell(fresh) { const n = notices.filter((x) => !x.read).length, name = n ? t(`Meldungen, ${n} neu`, `Notices, ${n} new`) : t("Meldungen", "Notices"); bell.hidden = !ready(); bell.classList.toggle("has", n > 0); $("b", bell).textContent = n > 9 ? "9+" : n || ""; bell.setAttribute("aria-label", name); bell.title = name; if (fresh && n) { bell.classList.remove("ring"); void bell.offsetWidth; bell.classList.add("ring"); } }
  function noticeView() {
    const l = el("ol", "note-list", ...notices.map((n) => el("li", n.read ? "" : "new", el("b", "", n.title), el("span", "amount", n.text), el("small", "", new Date(n.at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))))), tick = (k, g, e, after) => { const c = set(el("input"), { type: "checkbox", checked: !!book.tell[k] }); c.addEventListener("change", async () => { book.tell[k] = c.checked; if (after && c.checked && !(await after())) { book.tell[k] = c.checked = false; app().toast(t("Mitteilungen sind für Verdiento gesperrt. Erlauben Sie sie in den Einstellungen des Browsers oder Telefons.", "Notifications are blocked for Verdiento. Allow them in the browser's or phone's settings.")); } saveBook(); app().remind(); }); return el("label", "check", c, el("span", "", t(g, e))); };
    show(t("Meldungen", "Notices"), notices.length ? l : note(t("Noch keine Meldungen. Hier steht, wenn Lohn eingeht, eine Zahlung ansteht oder das Budget knapp wird.", "No notices yet. This is where you see when pay arrives, a payment is coming up or the budget runs low.")), el("section", "rep-part", el("h4", "", t("Was gemeldet wird", "What you're told about")), tick("income", "Eingänge, Zahltage und Abweichungen", "Money arriving, paydays and differences"), tick("bills", "Feste Zahlungen, einen Tag vorher", "Regular payments, a day before"), tick("budget", "Budget bei 80 % und wenn es aufgebraucht ist", "Budget at 80% and when it's used up"), !DEMO && tick("system", "Auch als Mitteilung des Geräts", "Also as a notification on this device", allowSystem),
      note(native ? t("Zahltage und feste Zahlungen melden sich auch, wenn Verdiento geschlossen ist. Eingänge erkennt Verdiento, sobald Sie einen Kontoauszug einlesen.", "Paydays and regular payments are announced even when Verdiento is closed. Money arriving is recognised as soon as you read a bank statement.") : t("Im Browser erscheinen Mitteilungen, solange Verdiento geöffnet ist. Eingänge erkennt Verdiento, sobald Sie einen Kontoauszug einlesen.", "In the browser, notifications appear while Verdiento is open. Money arriving is recognised as soon as you read a bank statement."))));
    if (notices.some((n) => !n.read)) { notices.forEach((n) => { n.read = true; }); saveNotices(); redraw(); }
  }
  bell.addEventListener("click", noticeView);
  // For the phone app: it can announce regular payments while it's closed.
  function reminders() {
    if (!ready() || !book.tell.bills) return []; const out = [], now = Date.now();
    book.fixed.forEach((f) => [0, 1].forEach((k) => { const m = otherMonth(thisMonth(), k), on = `${m}-${String(Math.min(f.day, +lastDay(m).slice(8))).padStart(2, "0")}`, when = at(plus(on, -1)); when.setHours(18, 0, 0, 0); if (when.getTime() > now) out.push({ at: when.toISOString(), title: t(`Morgen fällig: ${f.name}`, `Due tomorrow: ${f.name}`), body: t(`${eur(f.cents)} gehen von Ihrem Konto ab.`, `${eur(f.cents)} will leave your account.`) }); }));
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }

  /* ---------- protection ---------- */
  async function wipe(question) { if (!confirm(question)) return; const id = who; stop(); await forget(id).catch(() => {}); await start(); app().toast(t("Gelddaten gelöscht.", "Money data deleted.")); }
  function protect() {
    const has = box.hasPassword(), li = (g, e) => el("li", "", t(g, e));
    show(t("Schutz Ihrer Gelddaten", "Protecting your money data"), el("ul", "rep-why", li("Verschlüsselt mit AES-256. Der Schlüssel liegt in Ihrem Browser und lässt sich dort nicht auslesen.", "Encrypted with AES-256. The key is in your browser and can't be read out of it."), li("Nur auf diesem Gerät: nicht auf dem Server, nicht auf Ihren anderen Geräten. Sichern Sie Buchungen als CSV, wenn Sie das Gerät wechseln.", "On this device only: not on the server, not on your other devices. Save your entries as CSV when you change devices."), li("Von Kontonummern werden nur Anfang und Ende gespeichert, von Abrechnungen nur die Zahlen.", "Only the beginning and end of account numbers are kept, and only the numbers from payslips.")),
      !DEMO && el("section", "rep-part", el("h4", "", has ? t("Eigenes Passwort ist an", "Your own password is on") : t("Eigenes Passwort für die Gelddaten", "Your own password for the money data")), note(has ? t("Nach fünf Minuten ohne Eingabe, oder wenn Sie Verdiento eine Minute verlassen, wird es wieder gebraucht.", "It's needed again after five minutes without input, or when you leave Verdiento for a minute.") : t("Dann kann niemand diese Daten öffnen, auch nicht mit Ihrem entsperrten Gerät. Vergessen Sie es nicht: Ohne das Passwort sind die Daten verloren.", "Then nobody can open this data, even on your unlocked device. Don't forget it: without the password the data is lost.")),
        has ? el("div", "btn-row", btn(t("Jetzt sperren", "Lock now"), "ghost", () => { lock(); }), btn(t("Passwort entfernen", "Remove the password"), "ghost", async () => { await box.dropPassword(); redraw(); protect(); })) : form([keepApart(), field(t("Neues Passwort", "New password"), "a", "", { type: "password", autocomplete: "new-password", hint: t("mindestens 10 Zeichen", "at least 10 characters") }), field(t("Wiederholen", "Repeat it"), "b", "", { type: "password", autocomplete: "new-password" })], t("Passwort einschalten", "Turn the password on"), async (x) => {
          if (x.a.value.length < 10) stop4(t("Nehmen Sie mindestens 10 Zeichen.", "Use at least 10 characters.")); if (x.a.value !== x.b.value) stop4(t("Die beiden Passwörter sind verschieden.", "The two passwords are different.")); await box.setPassword(x.a.value); touched = Date.now(); redraw(); protect(); app().toast(t("Ihre Gelddaten sind jetzt mit Ihrem Passwort verschlüsselt.", "Your money data is now encrypted with your password."));
        })), el("div", "sheet-actions", btn(t("Alle Gelddaten löschen", "Delete all money data"), "danger", () => wipe(t("Alle Buchungen, festen Zahlungen und geprüften Abrechnungen auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.", "Delete all entries, regular payments and checked payslips on this device? This can't be undone."))), el("span", "spacer"), btn(t("Buchungen sichern (CSV)", "Save entries (CSV)"), "ghost", () => saveCsv([...book.items]))));
  }
  let touched = Date.now(), away = 0;
  function lock() { if (!ready() || !box.hasPassword() || !box.lock()) return; state = "locked"; book = EMPTY(); slips = []; notices = []; sig = ""; if (dialog.open) dialog.close(); render(); }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach((e) => addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (Date.now() - touched > 5 * 60000) lock(); }, 15000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) away = Date.now(); else { if (away && Date.now() - away > 60000) lock(); if (ready()) redraw(); } });
  dialog.addEventListener("close", () => { if (!dialog.open) body.replaceChildren(); }); // it may have been opened again already
  const x = $("#moneyClose"); x.setAttribute("aria-label", t("Schließen", "Close")); x.addEventListener("click", () => dialog.close());
  window.PaydialMoney = { start, stop, render, forget, reminders, lock, readSlip, importLook };
})();
