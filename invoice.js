/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Invoices for self-employed work, made from the shifts already recorded.
   A job with a client is self-employed: it leaves the wage calculation, its unbilled shifts become an invoice, and the
   due date shows among the paydays. Two ways to send it:
   1. Print it or save it as a PDF. Works for everyone. These invoices are kept on this device only.
   2. Through the person's own Mollie account, if the owner has set up the server (config.js, invoiceUrl): the client gets it
      by email and pays online, and it turns to "paid" here by itself. The money never passes through Verdiento.
   Contents follow § 14 (4) UStG and § 34a UStDV. Clients in Germany only.
   Texts here are in both languages, so the panel is translate="no". The invoice itself is always in German. */
(function () {
  "use strict";
  // Coming back from Mollie: take the code out of the address before anything else reads it.
  const back = new URLSearchParams(location.search);
  let returned = (back.get("state") || "").startsWith("pdl-") ? { state: back.get("state"), code: back.get("code") } : null;
  if (returned) history.replaceState(null, "", location.pathname);

  const $ = (s, el = document) => el.querySelector(s);
  const panel = $("#invoices"), dialog = $("#invDialog"), body = $("#invBody");
  if (!panel || !dialog) return;
  const de = !!(window.PaydialI18n && window.PaydialI18n.lang === "de"), t = (g, e) => (de ? g : e), locale = de ? "de-DE" : "en-GB";
  const cfg = window.PUNCHCARD_CONFIG || {}, DEMO = window.PaydialDemo, app = () => window.PaydialApp || {};
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const eur = (c, l = locale) => new Intl.NumberFormat(l, { style: "currency", currency: "EUR" }).format(c / 100);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const at = (s) => new Date(s + "T12:00:00"), today = () => iso(new Date());
  const day = (s) => at(s).toLocaleDateString(locale, { day: "numeric", month: "short" });
  const dayDe = (s) => at(s).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
  function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k != null && k !== false)); return e; }
  const btn = (text, cls, run) => { const b = el("button", "btn " + cls, text); b.type = "button"; b.addEventListener("click", run); return b; };

  /* ---------- what is kept ---------- */
  const key = () => `punchcard.invoices.${app().user()}`;
  const load = () => Object.assign({ me: {}, clients: {}, list: [], next: 1, pending: {} }, app().store.get(key()) || {});
  const save = (d) => app().store.set(key(), d);
  const ready = () => !!(app().user && app().user());
  const isClient = (id) => ready() && !!load().clients[id];
  const late = (v) => v.status === "overdue" || (v.status === "open" && v.due < today());
  // A cancelled invoice frees its shifts, so they can be billed again.
  const billed = (d) => new Set(d.list.filter((v) => ["open", "overdue", "paid"].includes(v.status)).flatMap((v) => v.shifts || []));
  function unbilled(d, jobId, w = app().work()) {
    const done = billed(d), from = d.clients[jobId].from || "";
    return w.shifts.filter((s) => s.jobId === jobId && s.cents > 0 && s.date >= from && !done.has(s.id)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 100);
  }
  // Open invoices with their due date, for the paydays list.
  function due() {
    if (!ready()) return [];
    const d = load();
    return d.list.filter((v) => ["open", "overdue"].includes(v.status) && !v.storno).map((v) => ({ id: v.id, no: v.no || "", jobId: v.jobId, name: nameOf(d.clients[v.jobId]) || v.name || "", total: v.total / 100, due: v.due }));
  }
  // Money clients have paid between two days, for the month's report.
  const paid = (from, to) => (ready() ? load().list.filter((v) => v.status === "paid" && !v.storno && (v.paidAt || "") >= from && v.paidAt <= to).map((v) => ({ no: v.no || "", name: v.name || nameOf(v.client), cents: v.total, date: v.paidAt })) : []);
  const nameOf = (c) => (c ? (c.type === "business" ? c.org : `${c.given} ${c.family}`) : "");

  /* ---------- the server ---------- */
  let link = DEMO ? { linked: true, demo: true } : null, askedFor = "", busy = false;
  const online = () => !!cfg.invoiceUrl && app().signedIn && app().signedIn();
  async function server(msg) {
    const r = await fetch(cfg.invoiceUrl, { method: "POST", headers: { "content-type": "application/json", apikey: cfg.supabaseAnonKey, authorization: `Bearer ${await app().token()}` }, body: JSON.stringify(msg), signal: AbortSignal.timeout(30000) });
    const a = await r.json().catch(() => ({ error: "unavailable" }));
    if (!r.ok || a.error) throw Object.assign(new Error(a.error || "unavailable"), { field: a.field });
    return a;
  }
  function merge(rows) {
    const d = load(), news = [];
    rows.forEach((r) => {
      const old = d.list.find((v) => v.id === r.id);
      if (old && old.status !== "paid" && r.status === "paid") news.push(r);
      if (old) Object.assign(old, r); else d.list.push(Object.assign({ via: "mollie", name: nameOf(d.clients[r.jobId]) }, r));
      if (d.pending[r.jobId] && d.pending[r.jobId].id === r.id) delete d.pending[r.jobId];
    });
    save(d);
    news.forEach((r) => app().toast(t(`Rechnung ${r.no} ist bezahlt.`, `Invoice ${r.no} has been paid.`)));
  }
  async function sync() {
    if (!online() || busy) return;
    busy = true;
    const u = app().user(), back = returned; returned = null;
    try {
      const a = await server(back ? (back.code ? { do: "finish", ...back } : { do: "status" }) : { do: "status" });
      if (u !== app().user()) return;
      link = a; merge(a.list);
      if (back) app().toast(back.code ? t("Mollie ist verbunden.", "Mollie is connected.") : t("Mollie wurde nicht verbunden.", "Mollie wasn't connected."));
      app().redraw();
    } catch (e) { if (back) app().toast(problem(e)); } finally { busy = false; }
  }
  const FIELDS = { email: ["E-Mail", "email"], street: ["Straße", "street"], zip: ["Postleitzahl", "postcode"], city: ["Ort", "town"], vat: ["USt-IdNr. oder Registernummer", "VAT ID or register number"], org: ["Firma", "company"], given: ["Vorname", "first name"], family: ["Nachname", "last name"], taxNo: ["Steuernummer", "tax number"] };
  function problem(e) {
    const f = FIELDS[e.field];
    if (f) return t(`Bitte prüfen: ${f[0]}.`, `Please check the ${f[1]}.`);
    return e.message === "reconnect" ? t("Die Verbindung zu Mollie ist abgelaufen. Verbinden Sie es neu.", "The connection to Mollie has ended. Connect it again.")
      : e.message === "limit" ? t("Das Tageslimit von 30 Rechnungen ist erreicht.", "You've reached today's limit of 30 invoices.")
      : e.message === "mollie" ? t("Mollie hat die Rechnung nicht angenommen. Prüfen Sie die Angaben und Ihr Mollie-Konto.", "Mollie didn't accept the invoice. Check the details and your Mollie account.")
      : e.field === "state" ? t("Das hat zu lange gedauert. Verbinden Sie Mollie noch einmal.", "That took too long. Connect Mollie again.")
      : t("Keine Antwort vom Server. Versuchen Sie es noch einmal; doppelt gesendet wird nichts.", "No answer from the server. Try again; nothing is sent twice.");
  }

  /* ---------- the invoice on paper ---------- */
  function build(jobId, list) {
    const d = load(), c = d.clients[jobId], small = !!d.me.small, date = today(), num = (n) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
    const lines = list.map((s) => ({ id: s.id, text: `${c.service}, ${dayDe(s.date)}, ${s.start}–${s.end} (${num(s.hours)} Std. à ${eur(Math.round(s.rate * 100), "de-DE")})`, cents: s.cents }));
    const net = lines.reduce((a, l) => a + l.cents, 0), vat = small ? 0 : Math.round(net * .19);
    return { id: crypto.randomUUID(), jobId, name: nameOf(c), me: { ...d.me }, client: { ...c }, date, due: plus(date, c.term), from: list[0].date, to: list[list.length - 1].date, small, lines, net, vat, total: net + vat, shifts: list.map((s) => s.id), status: "draft" };
  }
  function paper(v) {
    const p = el("article", "inv-paper"), c = v.client, m = v.me;
    p.lang = "de";
    if (!c) { p.append(el("p", "", t("Diese Rechnung wurde auf einem anderen Gerät erstellt. Das PDF öffnet sie vollständig.", "This invoice was made on another device. The PDF has all of it."))); return p; }
    const facts = el("dl");
    [["Rechnungsnummer", v.no || "wird vergeben"], v.storno && ["Storno zu", v.storno], ["Rechnungsdatum", dayDe(v.date)], ["Leistungszeitraum", v.from === v.to ? dayDe(v.from) : `${dayDe(v.from)} – ${dayDe(v.to)}`], !v.storno && ["Zahlbar bis", dayDe(v.due)]].filter(Boolean).forEach(([a, b]) => facts.append(el("dt", "", a), el("dd", "", b)));
    const table = el("table"), rows = el("tbody"), sums = el("tfoot"), row = (a, b, cls) => el("tr", cls, el("td", "", a), el("td", "num", b));
    v.lines.forEach((l) => rows.append(row(l.text, eur(l.cents, "de-DE"))));
    if (!v.small) sums.append(row("Netto", eur(v.net, "de-DE")), row("Umsatzsteuer 19 %", eur(v.vat, "de-DE")));
    sums.append(row("Gesamtbetrag", eur(v.total, "de-DE"), "sum"));
    table.append(rows, sums);
    const notes = el("div", "inv-notes");
    if (v.small) notes.append(el("p", "", "Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG."));
    if (!v.storno && m.iban && v.via !== "mollie") notes.append(el("p", "", `Bitte überweisen Sie den Betrag bis zum ${dayDe(v.due)} auf das Konto ${m.iban}${v.no ? `, Verwendungszweck ${v.no}` : ""}.`));
    const title = el("h4", "", v.storno ? "Stornorechnung" : "Rechnung");
    if (["paid", "cancelled"].includes(v.status)) title.append(el("span", `inv-stamp ${v.status}`, v.status === "paid" ? "Bezahlt" : "Storniert"));
    p.append(
      el("header", "", el("div", "inv-from", el("b", "", m.name), el("span", "", `${m.street}, ${m.zip} ${m.city}`), el("span", "", `Steuernummer / USt-IdNr.: ${m.taxNo}`))),
      el("address", "", el("b", "", nameOf(c)), el("span", "", c.street), el("span", "", `${c.zip} ${c.city}`), c.vat && el("span", "", `USt-IdNr.: ${c.vat}`)),
      title, facts, table, notes);
    return p;
  }
  function print(v) {
    const box = $("#print"); box.textContent = "";
    const sec = el("section", "inv-print", paper(v)); sec.setAttribute("translate", "no"); box.append(sec);
    dialog.close(); setTimeout(() => window.print(), 350);
  }

  /* ---------- the sheet ---------- */
  function show(title, ...kids) {
    $("#invTitle").textContent = title;
    body.replaceChildren(...kids.filter(Boolean));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  const note = (text) => el("p", "small-print", text);
  function field(label, name, value, more = {}) {
    const i = document.createElement(more.options ? "select" : "input");
    if (more.options) more.options.forEach(([v, x]) => i.add(new Option(x, v)));
    i.name = name;
    Object.entries(more).forEach(([k, v]) => { if (k !== "options" && k !== "hint") i[k] = v; });
    if (value != null && value !== "") i.value = value;
    if (!more.options && more.required === undefined) i.required = true;
    return el("label", more.wide ? "wide" : "", el("span", "", label), i, more.hint && el("small", "", more.hint));
  }
  const values = (f) => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()]));

  function askClient(jobId) {
    const d = load(), w = app().work(), free = w.jobs.filter((j) => !d.clients[j.id]);
    const c = d.clients[jobId] || { type: "business", term: 14, from: today().slice(0, 8) + "01" }, m = d.me, first = !m.name;
    if (!jobId && !free.length) { show(t("Neuer Kunde", "New client"), note(t("Legen Sie zuerst in den Einstellungen einen Job für diesen Kunden an, mit dem Stundensatz.", "First add a job for this client in Settings, with the hourly rate."))); return; }
    const f = el("form", "inv-form"), grid = el("div", "inv-grid"), mine = el("div", "inv-grid"), err = el("p", "error"); err.setAttribute("role", "alert");
    const type = field(t("Der Kunde ist", "The client is"), "type", c.type, { options: [["business", t("ein Unternehmen", "a business")], ["consumer", t("eine Privatperson", "a private person")]] });
    const who = el("div", "inv-grid wide");
    const fillWho = () => who.replaceChildren(...($("select", type).value === "business"
      ? [field(t("Firma", "Company"), "org", c.org, { maxLength: 100 }), field(t("USt-IdNr. der Firma", "Company's VAT ID"), "vat", c.vat, { required: false, pattern: "DE[0-9]{9}", placeholder: "DE123456789" }), field(t("oder Registernummer", "or register number"), "reg", c.reg, { required: false, maxLength: 40, placeholder: "HRB 12345" })]
      : [field(t("Vorname", "First name"), "given", c.given, { minLength: 2, maxLength: 50 }), field(t("Nachname", "Last name"), "family", c.family, { minLength: 2, maxLength: 50 })]));
    fillWho(); $("select", type).addEventListener("change", fillWho);
    if (!jobId) grid.append(field(t("Job in Verdiento", "Job in Verdiento"), "job", "", { options: free.map((j) => [j.id, j.name]) }));
    grid.append(type, who, field(t("Leistung", "Service"), "service", c.service, { maxLength: 40, placeholder: t("z. B. Nachhilfe Mathematik", "e.g. Nachhilfe Mathematik"), hint: t("Steht so auf der Rechnung.", "Printed on the invoice, so write it in German.") }),
      field("E-Mail", "email", c.email, { type: "email", maxLength: 200 }), field(t("Straße und Hausnummer", "Street and number"), "street", c.street, { maxLength: 100 }),
      field(t("Postleitzahl", "Postcode"), "zip", c.zip, { pattern: "[0-9]{5}", inputMode: "numeric" }), field(t("Ort", "Town"), "city", c.city, { maxLength: 60 }),
      field(t("Zahlungsziel", "Payment within"), "term", String(c.term), { options: [7, 14, 30, 45, 60].map((n) => [String(n), t(`${n} Tage`, `${n} days`)]) }),
      field(t("Schichten abrechnen ab", "Bill shifts from"), "from", c.from, { type: "date" }));
    mine.append(field(t("Ihr vollständiger Name", "Your full name"), "m_name", m.name, { maxLength: 80, autocomplete: "name" }), field(t("Straße und Hausnummer", "Street and number"), "m_street", m.street, { maxLength: 100, autocomplete: "street-address" }),
      field(t("Postleitzahl", "Postcode"), "m_zip", m.zip, { pattern: "[0-9]{5}", inputMode: "numeric", autocomplete: "postal-code" }), field(t("Ort", "Town"), "m_city", m.city, { maxLength: 60 }),
      field(t("Steuernummer oder USt-IdNr.", "Tax number or VAT ID"), "m_taxNo", m.taxNo, { maxLength: 30, hint: t("Nicht die Steuer-ID. Sie bekommen die Nummer vom Finanzamt.", "Not your personal tax ID. The tax office gives you this one.") }), field(t("IBAN für Überweisungen", "IBAN for transfers"), "m_iban", m.iban, { required: false, maxLength: 42 }),
      field(t("Umsatzsteuer", "VAT"), "m_small", m.small === false ? "no" : "yes", { options: [["yes", t("Kleinunternehmer, keine Umsatzsteuer (§ 19 UStG)", "Small business, no VAT (§ 19 UStG)")], ["no", t("Ich berechne 19 % Umsatzsteuer", "I charge 19% VAT")]] }));
    const own = el("details", "inv-own", el("summary", "", t("Ihre Angaben auf der Rechnung", "Your details on the invoice")), mine);
    own.open = first;
    // A closed section can't show which of its fields is missing.
    f.addEventListener("invalid", (e) => { if (own.contains(e.target)) own.open = true; }, true);
    const go = el("button", "btn primary", t("Speichern", "Save")); go.type = "submit";
    const drop = jobId && btn(t("Wieder als Anstellung führen", "Treat as employment again"), "ghost", () => { const n = load(); delete n.clients[jobId]; save(n); dialog.close(); app().redraw(); });
    f.append(...[!jobId && note(t("Nur für selbstständige Arbeit. Als Angestellter bekommen Sie Lohn und schreiben Ihrem Arbeitgeber keine Rechnung.", "For self-employed work only. As an employee you're paid wages and don't invoice your employer.")), grid, own, err, el("div", "btn-row", go, drop)].filter(Boolean));
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = values(f), n = load(), id = jobId || v.job;
      if (v.type === "business" && !v.vat && !v.reg) { err.textContent = t("Bitte die USt-IdNr. oder die Registernummer der Firma angeben.", "Enter the company's VAT ID or register number."); return; }
      n.me = { name: v.m_name, street: v.m_street, zip: v.m_zip, city: v.m_city, taxNo: v.m_taxNo, iban: v.m_iban, small: v.m_small === "yes" };
      n.clients[id] = { type: v.type, org: v.org, vat: v.vat, reg: v.reg, given: v.given, family: v.family, service: v.service, email: v.email, street: v.street, zip: v.zip, city: v.city, term: Number(v.term), from: v.from };
      save(n); app().redraw();
      if (unbilled(n, id).length) draft(id); else { dialog.close(); app().toast(t("Kunde gespeichert.", "Client saved.")); }
    });
    show(jobId ? nameOf(c) : t("Neuer Kunde", "New client"), f);
  }

  function draft(jobId) {
    const d = load(), stuck = d.pending[jobId];
    if (stuck) { // the last try got no answer: send exactly the same again, which can't create a second invoice
      const err = el("p", "error"); err.setAttribute("role", "alert");
      show(t("Noch einmal senden", "Send again"), note(t("Beim letzten Versuch kam keine Antwort. Erneutes Senden erzeugt keine zweite Rechnung.", "The last try got no answer. Sending again won't create a second invoice.")), paper(stuck), err, el("div", "btn-row", btn(t("Erneut senden", "Send again"), "primary", (e) => send(stuck, e.currentTarget, err))));
      return;
    }
    const list = unbilled(d, jobId), off = new Set();
    if (!list.length) return;
    const pick = el("ul", "inv-pick"), hold = el("div", "inv-hold"), acts = el("div", "btn-row"), err = el("p", "error"); err.setAttribute("role", "alert");
    let v;
    const draw = () => {
      const on = list.filter((s) => !off.has(s.id));
      acts.hidden = !on.length;
      if (!on.length) { hold.replaceChildren(note(t("Wählen Sie mindestens eine Schicht.", "Choose at least one shift."))); return; }
      v = build(jobId, on); hold.replaceChildren(paper(v));
    };
    list.forEach((s) => {
      const i = el("input"); i.type = "checkbox"; i.checked = true;
      i.addEventListener("change", () => { if (i.checked) off.delete(s.id); else off.add(s.id); draw(); });
      pick.append(el("li", "", el("label", "", i, el("span", "", `${day(s.date)}, ${s.start}–${s.end}`), el("b", "amount", eur(s.cents)))));
    });
    if (link && link.linked) acts.append(btn(t("Mit Mollie senden", "Send with Mollie"), "primary", (e) => send(v, e.currentTarget, err)));
    acts.append(btn(t("Ohne Mollie erstellen", "Create without Mollie"), link && link.linked ? "ghost" : "primary", () => {
      const n = load(); v.no = number(n); v.status = "open"; v.via = "device"; n.list.push(v); save(n); app().redraw(); detail(v.id);
    }), btn(t("Angaben ändern", "Edit details"), "ghost", () => askClient(jobId)));
    draw();
    show(t("Aus Schichten wird eine Rechnung", "Your shifts, as an invoice"), pick, hold, link && link.linked && note(link.demo ? t("Demo: Es wird nichts gesendet.", "Demo: nothing is sent.") : `${t("Mollie sendet die Rechnung an", "Mollie sends the invoice to")} ${d.clients[jobId].email}. ${link.test ? t("Testmodus: Es fließt kein Geld.", "Test mode: no money moves.") : ""}`), err, acts);
    hold.classList.add("fresh");
  }
  // Each number is used once, also for cancellations, and there are no gaps.
  const number = (d) => `RE-${today().slice(0, 4)}-${String(d.next++).padStart(3, "0")}`;

  async function send(v, b, err) {
    err.textContent = ""; b.disabled = true;
    const was = b.textContent; b.textContent = t("Wird gesendet", "Sending");
    try {
      if (DEMO) { await new Promise((r) => setTimeout(r, 700)); const n = load(); Object.assign(v, { via: "mollie", status: "open", no: number(n) }); n.list.push(v); save(n); } else {
        const n = load(); n.pending[v.jobId] = v; save(n);
        const c = v.client, a = await server({ do: "send", invoice: { id: v.id, jobId: v.jobId, client: { type: c.type, org: c.org, vat: c.vat, reg: c.reg, given: c.given, family: c.family, email: c.email, street: c.street, zip: c.zip, city: c.city }, lines: v.lines.map((l) => ({ text: l.text, cents: l.cents })), shifts: v.shifts, small: v.small, taxNo: v.me.taxNo, term: c.term } });
        const done = load(); delete done.pending[v.jobId]; done.list = done.list.filter((x) => x.id !== v.id); done.list.push(Object.assign(v, a.invoice, { via: "mollie" })); save(done);
      }
      app().redraw(); detail(v.id); app().toast(DEMO ? t("Demo: so sieht eine gesendete Rechnung aus.", "Demo: this is what a sent invoice looks like.") : t("Rechnung gesendet.", "Invoice sent."));
    } catch (e) {
      // Refused for certain: let the person correct it. No answer: keep it, so the same one is tried again.
      if (["bad", "mollie", "reconnect", "limit", "sign_in"].includes(e.message) && !DEMO) { const n = load(); delete n.pending[v.jobId]; save(n); }
      err.textContent = problem(e); b.disabled = false; b.textContent = was;
    }
  }

  function detail(id) {
    const v = load().list.find((x) => x.id === id);
    if (!v) return;
    const set = (more) => { const n = load(); Object.assign(n.list.find((x) => x.id === id), more); save(n); app().redraw(); detail(id); };
    const open = ["open", "overdue"].includes(v.status) && !v.storno, acts = el("div", "btn-row"), err = el("p", "error"); err.setAttribute("role", "alert");
    const track = el("ol", "inv-track");
    if (!v.storno && v.status !== "cancelled") {
      [[v.via === "mollie" ? t("Gesendet", "Sent") : t("Erstellt", "Created"), day(v.date), true], [late(v) ? t("Überfällig seit", "Overdue since") : t("Fällig", "Due"), day(v.due), late(v) || v.status === "paid"], [t("Bezahlt", "Paid"), v.paidAt ? day(v.paidAt) : t("offen", "open"), v.status === "paid"]]
        .forEach(([a, b, on], i) => { const li = el("li", (on ? "on" : "") + (i === 1 && late(v) ? " late" : ""), el("b", "", a), el("span", "", b)); track.append(li); });
    }
    if (v.via === "mollie" && v.pay && open) acts.append(btn(t("Zahlungslink kopieren", "Copy payment link"), "primary", async () => { try { await navigator.clipboard.writeText(v.pay); app().toast(t("Link kopiert.", "Link copied.")); } catch { err.textContent = v.pay; } }));
    if (DEMO && v.via === "mollie" && open) acts.append(btn(t("Zahlung zeigen", "Show the payment arriving"), "primary", () => { set({ status: "paid", paidAt: today() }); app().toast(t(`Rechnung ${v.no} ist bezahlt.`, `Invoice ${v.no} has been paid.`)); }));
    if (v.pdf) { const a = el("a", "btn ghost", "PDF"); a.href = v.pdf; a.target = "_blank"; a.rel = "noopener noreferrer"; acts.append(a); }
    else if (!native && v.client && v.via !== "mollie") acts.append(btn(t("Drucken oder als PDF sichern", "Print or save as PDF"), "primary", () => print(v)));
    if (v.via === "device" && open) acts.append(btn(t("Geld ist da", "Money has arrived"), "ghost", () => set({ status: "paid", paidAt: today() })));
    if (open) acts.append(btn(t("Stornieren", "Cancel invoice"), "ghost", async (e) => {
      if (!confirm(t(`Rechnung ${v.no} stornieren? Die Schichten können Sie danach neu abrechnen.`, `Cancel invoice ${v.no}? You can bill its shifts again afterwards.`))) return;
      if (v.via === "mollie" && !DEMO) { const b = e.target; b.disabled = true; try { merge([(await server({ do: "cancel", id })).invoice]); app().redraw(); detail(id); } catch (x) { err.textContent = problem(x); b.disabled = false; } return; }
      // An issued invoice isn't deleted: a cancellation with its own number takes it back.
      const n = load(), neg = { ...v, id: crypto.randomUUID(), storno: v.no, no: number(n), date: today(), status: "cancelled", shifts: [], net: -v.net, vat: -v.vat, total: -v.total, lines: v.lines.map((l) => ({ ...l, cents: -l.cents })) };
      n.list.find((x) => x.id === id).status = "cancelled"; n.list.push(neg); save(n); app().redraw(); detail(neg.id);
    }));
    show(v.no || t("Rechnung", "Invoice"), track.children.length && track, paper(v), v.via === "device" && note(t("Nur auf diesem Gerät gespeichert. Sichern Sie ein PDF und bewahren Sie es acht Jahre auf.", "Kept on this device only. Save a PDF and keep it for eight years.") + (native ? " " + t("Zum Drucken öffnen Sie Verdiento im Browser.", "To print, open Verdiento in a browser.") : "")), err, acts);
  }

  /* ---------- the panel ---------- */
  let sig = "";
  function render() {
    if (!ready() || !app().work) { panel.hidden = true; return; }
    const d = load(), w = app().work();
    if (askedFor !== app().user()) { askedFor = app().user(); if (!DEMO) link = null; sync(); }
    const clients = Object.keys(d.clients).map((id) => ({ id, job: w.jobs.find((j) => j.id === id), list: unbilled(d, id, w) })).filter((c) => c.job || c.list.length);
    const s = JSON.stringify([app().user(), d.list.map((v) => [v.id, v.status, v.no]), clients.map((c) => [c.id, c.job, c.list.length, c.list.reduce((a, x) => a + x.cents, 0)]), link, today(), Object.keys(d.pending), d.clients]);
    if (s === sig) return;
    sig = s; panel.hidden = false;
    const head = el("div", "log-head", Object.assign(el("h3", "", t("Rechnungen", "Invoices")), { id: "invoicesTitle" }));
    const kids = [head];
    if (!clients.length && !d.list.length) {
      kids.push(note(t("Arbeiten Sie auch selbstständig? Aus Ihren Schichten wird mit einem Tipp eine Rechnung.", "Do you also work for yourself? One tap turns your shifts into an invoice.")), btn(t("Kunden anlegen", "Add a client"), "ghost", () => askClient()));
      panel.replaceChildren(...kids); return;
    }
    head.append(Object.assign(btn(t("Kunde", "Client"), "ghost small", () => askClient()), { ariaLabel: t("Kunden anlegen", "Add a client") }));
    clients.forEach((c) => {
      const sum = c.list.reduce((a, x) => a + x.cents, 0), n = c.list.length, name = nameOf(d.clients[c.id]);
      const edit = el("button", "link", name); edit.type = "button"; edit.addEventListener("click", () => askClient(c.id));
      const box = el("div", "inv-open", el("div", "", edit, el("span", "small-print", d.pending[c.id] ? t("Senden nicht abgeschlossen", "Sending didn't finish") : n ? t(`${n} ${n === 1 ? "Schicht" : "Schichten"} noch nicht abgerechnet`, `${n} ${n === 1 ? "shift" : "shifts"} not billed yet`) : t("Alles abgerechnet", "All billed"))));
      if (c.job) box.style.setProperty("--c", c.job.color);
      if (n || d.pending[c.id]) box.append(el("b", "amount", eur(d.pending[c.id] ? d.pending[c.id].total : sum)), btn(t("Rechnung erstellen", "Create invoice"), "primary small", () => draft(c.id)));
      kids.push(box);
    });
    const list = el("ol", "inv-list");
    [...d.list].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.no || "").localeCompare(a.no || "")).slice(0, 12).forEach((v) => {
      const state = v.storno ? ["cancelled", t("Storno", "Cancellation")] : late(v) ? ["overdue", t("überfällig", "overdue")] : { open: ["open", t(`fällig ${v.due ? day(v.due) : ""}`, `due ${v.due ? day(v.due) : ""}`)], paid: ["paid", t("bezahlt", "paid")], cancelled: ["cancelled", t("storniert", "cancelled")] }[v.status] || ["failed", t("nicht gesendet", "not sent")];
      const b = el("button", "inv-row", el("span", "inv-no", el("b", "", v.no || "–"), el("small", "", v.name || nameOf(d.clients[v.jobId]))), el("span", `inv-state ${state[0]}`, state[1]), el("b", "amount", eur(v.total)));
      b.type = "button"; b.addEventListener("click", () => detail(v.id));
      list.append(el("li", "", b));
    });
    if (list.children.length) kids.push(list);
    if (DEMO) kids.push(note(t("Demo mit einem Beispielkunden. Bezahlt wird später über Ihr eigenes Mollie-Konto.", "Demo with an example client. Later, payments run through your own Mollie account.")));
    else if (link && link.linked) kids.push(el("p", "small-print", (link.test ? t("Mit Mollie verbunden, Testmodus. ", "Connected to Mollie, test mode. ") : t("Mit Mollie verbunden. ", "Connected to Mollie. ")), Object.assign(el("button", "link", t("Trennen", "Disconnect")), { type: "button", onclick: async () => { if (!confirm(t("Mollie trennen? Gesendete Rechnungen bleiben in Ihrem Mollie-Konto.", "Disconnect Mollie? Sent invoices stay in your Mollie account."))) return; try { link = { ...link, ...(await server({ do: "disconnect" })) }; render(); } catch (e) { app().toast(problem(e)); } } })));
    else if (link && !native) kids.push(el("div", "inv-connect", note(t("Kunden online bezahlen lassen und sehen, wann das Geld da ist: mit Ihrem eigenen Mollie-Konto. Name, Anschrift und E-Mail des Kunden gehen dafür an Mollie.", "Let clients pay online and see when the money is in, with your own Mollie account. The client's name, address and email go to Mollie for this.")), btn(t("Mollie verbinden", "Connect Mollie"), "ghost", async () => {
      try { const u = new URL((await server({ do: "connect", lang: de ? "de" : "en" })).url); if (u.origin === "https://my.mollie.com") location.assign(u.href); } catch (e) { app().toast(problem(e)); }
    })));
    panel.replaceChildren(...kids);
  }
  $("#invClose").setAttribute("aria-label", t("Schließen", "Close"));
  $("#invClose").addEventListener("click", () => dialog.close());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && link && link.linked && !DEMO) sync(); });
  window.PaydialInvoices = { render, due, paid, isClient, count: () => (ready() ? load().list.filter((v) => v.via === "device").length : 0), forget: (uid) => app().store.del(`punchcard.invoices.${uid}`) };
})();
