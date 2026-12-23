/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   Reads account statements the way banks hand them out: CSV (any bank, columns are recognised by their names),
   CAMT.052/053 (the XML every bank in the euro area can export, also zipped) and MT940. Works without a connection;
   nothing is sent anywhere. Free of anything tied to a page, so tests can run it. */
(function (root) {
  "use strict";
  const MAX = 10 * 1024 * 1024, MOST = 20000;
  const clean = (s, n = 140) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  // Account numbers aren't needed for anything here, so only their ends are kept.
  const hideIban = (s) => s.replace(/\b([A-Z]{2}\d{2})(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, (m) => (/\d{8}/.test(m.replace(/ /g, "")) ? `${m.slice(0, 2)}…${m.replace(/ /g, "").slice(-4)}` : m));
  const problem = (code) => Object.assign(new Error(code), { code });

  /** "1.234,56", "-1,234.56", "1234.5", "12,00-", "+3,00 EUR" in cents, or null. */
  function cents(v) {
    let s = String(v == null ? "" : v).replace(/[\s\u00a0'’]|EUR|€/gi, "").replace(/[−–]/g, "-");
    const minus = /^-|-$|^\(.*\)$/.test(s); s = s.replace(/[-+()]/g, "");
    if (!/^\d[\d.,]*$/.test(s)) return null;
    const at = Math.max(s.lastIndexOf(","), s.lastIndexOf(".")), tail = s.length - at - 1;
    const both = s.includes(",") && s.includes("."), many = (s.match(/[.,]/g) || []).length > 1;
    const whole = at < 0 || (tail === 3 && (!both || many) && !(both && at === s.lastIndexOf(",") && s.indexOf(".") < at && tail !== 3)); // "1.234" is a thousand, not one and a bit
    const n = whole ? Number(s.replace(/[.,]/g, "")) : Number(`${s.slice(0, at).replace(/[.,]/g, "")}.${s.slice(at + 1)}`);
    return Number.isFinite(n) && n < 1e9 ? (minus ? -1 : 1) * Math.round(n * 100) : null;
  }
  const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y > 1999 && y < 2101 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null; };
  function day(v) {
    const s = String(v || "").trim(); let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return real(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/.exec(s))) return real(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) return real(+m[3], +m[2], +m[1]);
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return real(+m[1], +m[2], +m[3]);
    return null;
  }
  const item = (date, c, name, text, currency) => ({ date, cents: c, name: hideIban(clean(name, 80)), text: hideIban(clean(text)), currency: currency || "EUR" });

  /* ---------- CSV ---------- */
  function rows(text, sep) {
    const out = []; let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
      else if (ch === '"' && !cell.trim()) { quoted = true; cell = ""; }
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); out.push(row); row = []; cell = ""; if (out.length > MOST) break; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell.replace(/\r$/, "")); out.push(row); }
    return out;
  }
  // What banks call their columns. The first kind that fits wins, and each kind takes the leftmost column.
  const COLUMNS = {
    date: /^(buchungs(tag|datum)|buchung|datum|date|booking date|completed date|abschlussdatum|date completed|transaktionsdatum|umsatzdatum)$/,
    value: /^(wert(stellung)?(sdatum)?( \(valuta\))?|valuta(datum)?|started date|value date|startdatum)$/,
    debit: /^(soll|lastschrift|ausgang|belastung(en)?|debit|paid out|money out|ausgaben?)$/,
    credit: /^(haben|gutschrift(en)?|eingang|credit|paid in|money in|einnahmen?)$/,
    amount: /^(betrag|umsatz|amount|betrag in|umsatz in|transaktionsbetrag|amount in|betrag der buchung)$/,
    sign: /^(soll[ /]haben|s[ /]h|soll-haben-kennung|sollhabenkennz.*|kennzeichen)$/,
    payer: /^(zahlungspflichtige(\*?r|r\*?)?( ?\*?in)?|auftraggeber(in)?|zahler)$/,
    payee: /^(zahlungsempf(ä|ae)nger(\*?in)?|beg(ü|ue)nstigter|empf(ä|ae)nger)$/,
    name: /(beg(ü|ue)nstigter|zahlungsempf|empf(ä|ae)nger|auftraggeber|partner ?name|name zahlungsbeteiligter|payee|gegenpartei|gegenkonto(inhaber)|counterparty|merchant|h(ä|ae)ndler|^name$|description|beschreibung)/,
    purpose: /(verwendungszweck|purpose|payment reference|buchungsdetails)/, text: /(^reference|referenz$|buchungstext)/,
    kind: /(vorgang|umsatzart|umsatztyp|transaktionstyp|^type$|^typ$)/,
    currency: /^(w(ä|ae)hrung|currency)$/, state: /^(state|status)$/,
  };
  function csv(text) {
    const top = text.split("\n", 40).join("\n"), sep = [";", "\t", ","].map((s) => [top.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
    const all = rows(text, sep);
    let col = null, at = -1, unit = "";
    for (let i = 0; i < Math.min(all.length, 40) && at < 0; i++) {
      const heads = all[i].map((h) => clean(h, 60).toLowerCase().replace(/^\ufeff/, "").replace(/\s*[(\[]?(€|eur)[)\]]?$/, "").replace(/ in$/, "").trim()), c = {};
      for (const k in COLUMNS) { const n = heads.findIndex((h) => COLUMNS[k].test(h)); if (n >= 0) c[k] = n; }
      if ((c.date !== undefined || c.value !== undefined) && (c.amount !== undefined || (c.debit !== undefined && c.credit !== undefined))) { col = c; at = i; unit = /eur|€/i.test(all[i].join(" ")) ? "EUR" : ""; }
    }
    if (!col) throw problem("columns");
    const out = [], get = (r, k) => (col[k] === undefined ? "" : r[col[k]] || ""); let skipped = 0, balance = null;
    // Many banks write the balance above the table: "Kontostand vom 20.12.2026:";"1.234,56 €"
    all.slice(0, at).forEach((r) => { const i = r.findIndex((x) => /^(aktueller |letzter |neuer )?(kontostand|saldo|account balance|balance)\b/i.test(clean(x))); if (i < 0) return; const c = cents(r[i + 1]), d = (/\d{1,2}\.\d{1,2}\.\d{2,4}|\d{4}-\d\d-\d\d/.exec(r.join(" ")) || [""])[0]; if (c !== null) balance = { cents: c, date: day(d) }; });
    for (const r of all.slice(at + 1)) {
      if (r.filter((x) => x.trim()).length < 2) continue;
      const date = day(get(r, "date")) || day(get(r, "value"));
      let c = null;
      if (col.amount !== undefined) { c = cents(get(r, "amount")); if (c !== null && /^(s|soll|d|debit)$/i.test(get(r, "sign").trim())) c = -Math.abs(c); }
      if (c === null && col.debit !== undefined) { const d = cents(get(r, "debit")), h = cents(get(r, "credit")); if (d || h) c = Math.abs(h || 0) - Math.abs(d || 0); }
      if (!date || c === null) { if (date || /\d,\d\d/.test(r.join(";"))) skipped++; continue; } // totals, balances and bookings that aren't final yet
      if (/^(reverted|declined|failed|abgelehnt|storniert)$/i.test(get(r, "state").trim())) { skipped++; continue; }
      let who = c < 0 ? get(r, "payee") || get(r, "name") : get(r, "payer") || get(r, "name"), what = get(r, "purpose") || get(r, "text");
      const packed = who ? null : /(?:Auftraggeber|Empf(?:ä|ae)nger|Zahlungspflichtiger):\s*(.+?)\s*(?=(?:Kto\/IBAN|BLZ\/BIC|Buchungstext|Ref\.)\b|$)/.exec(what); // comdirect puts everything into one column
      if (packed) { who = packed[1]; what = (/Buchungstext:\s*(.+?)\s*(?=(?:Ref\.|End-to-End)|$)/.exec(what) || [, ""])[1]; }
      what = [what, col.purpose !== undefined && !get(r, "purpose") ? "" : get(r, "kind") || (col.purpose !== undefined ? get(r, "text") : "")].map((x) => clean(x)).filter(Boolean).join(", ");
      if (c) out.push(item(date, c, who || get(r, "text") || get(r, "kind"), what, clean(get(r, "currency"), 3).toUpperCase() || unit || "EUR"));
    }
    if (balance && !balance.date) balance = out.length ? { ...balance, date: out.reduce((a, i) => (i.date > a ? i.date : a), "") } : null;
    return { kind: "CSV", items: out, skipped, balance };
  }

  /* ---------- CAMT (XML) ---------- */
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const plain = (s) => s.replace(/<[^>]*>/g, " ").replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, (e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) || 32)) : ENT[e] || m));
  const parts = (xml, tag) => { const out = []; let i = 0; const open = new RegExp(`<${tag}(?:\\s[^>]*)?>`, "g"), end = `</${tag}>`; for (;;) { open.lastIndex = i; const m = open.exec(xml); if (!m) return out; const z = xml.indexOf(end, open.lastIndex); if (z < 0) return out; out.push(xml.slice(open.lastIndex, z)); i = z + end.length; } };
  const one = (xml, ...path) => path.reduce((x, tag) => (x === null ? null : parts(x, tag)[0] ?? null), xml);
  function camt(xml) {
    xml = xml.replace(/<!--[\s\S]*?-->/g, "").replace(/<(\/?)[\w-]+:/g, "<$1"); // without namespaces
    const out = []; let skipped = 0;
    for (const e of parts(xml, "Ntry")) {
      const amt = /<Amt\s+Ccy="([A-Z]{3})"\s*>\s*([\d.]+)\s*</.exec(e), dt = one(e, "BookgDt") || one(e, "ValDt") || "", date = day(plain(dt).trim());
      if (!amt || !date || /PDNG/.test(one(e, "Sts") || "")) { skipped++; continue; }
      const credit = (x) => /CRDT/.test(one(x.replace(/<NtryDtls>[\s\S]*<\/NtryDtls>/, ""), "CdtDbtInd") || "");
      const sign = credit(e) ? 1 : -1, tx = parts(e, "TxDtls"), split = tx.length > 1 && tx.every((t) => /<Amt\s+Ccy=/.test(t));
      const add = (t, c) => {
        const side = one(t, "RltdPties") || "", other = one(side, sign > 0 ? "Dbtr" : "Cdtr") || "", name = one(other, "Nm") || one(one(side, sign > 0 ? "UltmtDbtr" : "UltmtCdtr") || "", "Nm") || "";
        out.push(item(date, sign * c, plain(name) || plain(one(e, "AddtlNtryInf") || ""), plain(parts(one(t, "RmtInf") || "", "Ustrd").join("")) || plain(one(e, "AddtlNtryInf") || ""), amt[1]));
      };
      const sum = Math.round(Number(amt[2]) * 100);
      if (split) { const each = tx.map((t) => Math.round(Number(/<Amt\s+Ccy="[A-Z]{3}"\s*>\s*([\d.]+)/.exec(t)[1]) * 100)); if (each.reduce((a, b) => a + b, 0) === sum) { tx.forEach((t, i) => add(t, each[i])); continue; } }
      add(tx[0] || e, sum);
    }
    if (!out.length && !skipped && !/<(BkToCstmr|Stmt|Rpt)/.test(xml)) throw problem("unknown");
    let balance = null; for (const b of parts(xml, "Bal")) { // the last closing balance in the file
      const x = /<Amt\s+Ccy="[A-Z]{3}"\s*>\s*([\d.]+)\s*</.exec(b), d = day(plain(one(b, "Dt") || "").trim()); if (/<Cd>\s*(CLBD|ITBD)\s*</.test(b) && x && d && (!balance || d >= balance.date)) balance = { cents: (/DBIT/.test(one(b, "CdtDbtInd") || "") ? -1 : 1) * Math.round(Number(x[1]) * 100), date: d };
    }
    return { kind: "CAMT", items: out, skipped, balance };
  }

  /* ---------- MT940 ---------- */
  function mt940(text) {
    const out = [], fields = text.replace(/\r/g, "").split(/\n(?=:\d{2}[A-Z]?:|-\s*$|-\})/); let last = null, currency = "EUR", skipped = 0, balance = null;
    for (const f of fields) {
      const m = /^:?(\d{2}[A-Z]?):([\s\S]*)$/.exec(f.trim()); if (!m) continue;
      if (/^60/.test(m[1])) { const c = /^[CD]\d{6}([A-Z]{3})/.exec(m[2]); if (c) currency = c[1]; }
      if (m[1] === "62F") { const x = /^([CD])(\d{2})(\d{2})(\d{2})[A-Z]{3}(\d+,\d{0,2})/.exec(m[2]), d = x && real(2000 + +x[2], +x[3], +x[4]); if (d && (!balance || d >= balance.date)) balance = { cents: (x[1] === "D" ? -1 : 1) * Math.round(Number(x[5].replace(",", ".")) * 100), date: d }; }
      if (m[1] === "61") {
        const x = /^(\d{2})(\d{2})(\d{2})(\d{4})?(R?[CD])[A-Z]?(\d+,\d{0,2})/.exec(m[2]); last = null;
        if (!x) { skipped++; continue; }
        const date = real(2000 + +x[1], +x[2], +x[3]), c = Math.round(Number(x[6].replace(",", ".")) * 100), plus = x[5] === "C" || x[5] === "RD";
        if (!date) { skipped++; continue; }
        last = item(date, plus ? c : -c, "", "", currency); out.push(last);
      }
      if (m[1] === "86" && last) {
        const t = m[2].replace(/\n/g, ""), sub = {}; t.split("?").slice(1).forEach((s) => { const k = s.slice(0, 2); if (/^\d\d$/.test(k)) sub[k] = (sub[k] || "") + s.slice(2); });
        const purpose = Object.keys(sub).filter((k) => /^(2\d|6[0-3])$/.test(k)).sort().map((k) => sub[k]).join(""), svwz = /SVWZ\+([\s\S]*?)(?=(?:EREF|KREF|MREF|CRED|DEBT|ABWA|IBAN|BIC)\+|$)/.exec(purpose);
        const full = item(last.date, last.cents, `${sub[32] || ""}${sub[33] || ""}` || sub["00"] || "", Object.keys(sub).length ? (svwz ? svwz[1] : purpose) || sub["00"] : t, currency);
        last.name = full.name; last.text = full.text; last = null;
      }
    }
    if (!out.length && !skipped) throw problem("unknown");
    return { kind: "MT940", items: out, skipped, balance };
  }

  /* ---------- zip: some banks pack the XML files ---------- */
  async function unzip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22, total = 0; const out = [];
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw problem("unknown");
    let p = v.getUint32(e + 16, true);
    for (let i = Math.min(v.getUint16(e + 10, true), 200); i > 0 && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; i--) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n));
      p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!/\.(xml|csv|sta|mt940|txt)$/i.test(name) || at + 30 > b.length) continue;
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(from, from + size);
      if (how !== 0 && how !== 8) continue;
      const chunks = [], r = how === 0 ? null : new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      if (!r) { chunks.push(raw); total += raw.length; } else for (;;) { const { done, value } = await r.read(); if (done) break; total += value.length; if (total > 4 * MAX) { r.cancel(); throw problem("big"); } chunks.push(value); }
      out.push(new Uint8Array(await new Blob(chunks).arrayBuffer()));
    }
    return out;
  }

  function decode(b) { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); } }
  /** A statement file as { kind, items: [{ date, cents, name, text, currency }], skipped }. Throws with a `code`: big, unknown, columns, pdf, empty. */
  async function read(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length > MAX) throw problem("big");
    if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 3) {
      const all = []; for (const f of await unzip(b)) all.push(await read(f));
      if (!all.length) throw problem("unknown");
      return { kind: all[0].kind, items: all.flatMap((a) => a.items).slice(0, MOST), skipped: all.reduce((s, a) => s + a.skipped, 0), balance: all.map((a) => a.balance).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date)).pop() || null };
    }
    const t = decode(b).replace(/^\ufeff/, "");
    if (/^%PDF/.test(t)) throw problem("pdf");
    if (!t.trim()) throw problem("empty");
    if (/[\u0000]/.test(t.slice(0, 2000))) throw problem("unknown");
    const got = /^\s*<(\?xml|\w*:?Document)/.test(t) ? camt(t) : /(^|\n):(20|25|60F):/.test(t) && /\n:61:/.test(t) ? mt940(t) : csv(t);
    if (!got.items.length) throw problem("empty");
    return got;
  }

  /* ---------- what a booking is about ---------- */
  // Whole words or beginnings of words, lower case. The first group that fits wins.
  const KINDS = [
    ["own", /umbuchung|(ü|ue)bertrag (auf|von) (eigen|spar|tagesgeld)|tagesgeld|sparplan|spar(konto|en\b)|depot\b|eigenes konto|kreditkartenabrechnung|pocket|to eur |space\b/],
    ["home", /\bmiete?\b|kaltmiete|warmmiete|nebenkosten|hausverwaltung|wohnungsbau|wohnheim|studierendenwerk|studentenwerk|vonovia|deutsche wohnen|degewo|gewobag|howoge|stadtwerke|vattenfall|e\.on|eon energie|\benbw\b|\brwe\b|octopus energy|tibber|strom|gasag|rundfunk|beitragsservice/],
    ["health", /apotheke|\barzt|zahnarzt|praxis|krankenhaus|klinik|optiker|fielmann|krankenkasse|techniker kranken|\baok\b|barmer|\bdak\b/],
    ["deals", /versicherung|allianz|\bhuk\b|\bergo\b|telekom|vodafone|\bo2\b|telef(o|ó)nica|1&1|1und1|congstar|aldi talk|freenet|netflix|spotify|disney|youtube|amazon prime|prime video|apple\.com|itunes|google (one|storage|play)|icloud|adobe|microsoft|dazn|audible|mitgliedsbeitrag|fitness|mcfit|urban sports|clever fit|fitx/],
    ["food", /\brewe\b|edeka|\baldi\b|\blidl\b|\bnetto\b|penny|kaufland|\bnorma\b|\btegut\b|globus|denn.?s|alnatura|bio company|\bdm\b|dm.?drogerie|rossmann|m(ü|ue)ller (drogerie|handels)|b(ä|ae)cker|konditorei|metzger|supermarkt|getr(ä|ae)nke|flink|gorillas|picnic|hit markt/],
    ["travel", /\bbvg\b|\bmvg\b|\bhvv\b|\bvbb\b|\brmv\b|\bvrr\b|\bkvb\b|s-bahn|db vertrieb|deutsche bahn|bahn\.de|flixbus|flixtrain|deutschlandticket|jobticket|semesterticket|\buber\b|\bbolt\b|\bfreenow\b|taxi|tier mobility|\blime\b|nextbike|sixt|share now|miles mobility|tankstelle|\baral\b|\bshell\b|\besso\b|\bjet\b|totalenergies|parken|ryanair|lufthansa|eurowings|easyjet/],
    ["out", /restaurant|caf(é|e)\b|\bbar\b|bistro|imbiss|d(ö|oe)ner|kebap|pizz|burger|mcdonald|\bkfc\b|subway|starbucks|lieferando|wolt|uber ?eats|mensa|sushi|ramen|brauhaus|kneipe/],
    ["study", /semesterbeitrag|universit|hochschule|\btu berlin|buchhandlung|thalia|hugendubel|udemy|coursera|sprachkurs|volkshochschule|\bvhs\b/],
    ["shop", /amazon|\bamzn|ebay|zalando|\bikea\b|\bh ?& ?m\b|\bzara\b|c&a|primark|about you|otto\b|media ?markt|saturn|decathlon|\btk ?maxx|tedi\b|action\b|\bobi\b|bauhaus|hornbach|temu|shein|klarna|paypal/],
    ["fun", /kino|cinema|theater|konzert|eventim|ticketmaster|museum|steam|playstation|nintendo|\bxbox|\bclub\b|schwimmbad|b(ä|ae)derbetriebe|airbnb|booking\.com|hostel|hotel/],
    ["cash", /geldautomat|bargeld|\batm\b|auszahlung/],
  ];
  const WAGE = /\b(lohn|gehalt|entgelt|bez(ü|ue)ge|verg(ü|ue)tung|salary|wages?|payroll|arbeitslohn|verdienst)/i;
  function kindOf(it) {
    const s = `${it.name} ${it.text}`.toLowerCase();
    if (it.cents > 0) return WAGE.test(s) ? "wage" : KINDS[0][1].test(s) ? "own" : "income";
    const k = KINDS.find(([, re]) => re.test(s)); return k ? k[0] : "other";
  }

  // The same booking in two overlapping statements counts once; two equal ones in the same statement count twice.
  const mark = (it) => { let h = 0xcbf29ce484222325n; for (const ch of `${it.date}|${it.cents}|${(it.name + it.text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 60)}`) h = BigInt.asUintN(64, (h ^ BigInt(ch.codePointAt(0))) * 0x100000001b3n); return h.toString(36); };
  function fresh(items, known) {
    const have = new Map(), used = new Map(); known.forEach((k) => { const m = k.split(":")[0]; have.set(m, (have.get(m) || 0) + 1); });
    return items.flatMap((it) => { const m = mark(it), n = (used.get(m) || 0) + 1; used.set(m, n); return n > (have.get(m) || 0) ? [{ ...it, mark: `${m}:${n}` }] : []; });
  }

  // Payments that come back at about the same amount: rent, phone, subscriptions. Every month, or every 3, 6 or 12 months.
  function regular(items, today) {
    const by = new Map();
    items.filter((i) => i.cents < 0 && !["own", "cash", "food"].includes(i.cat)).forEach((i) => { const k = i.name.toLowerCase().replace(/[\d\W_]+/g, " ").trim(); if (k) by.set(k, [...(by.get(k) || []), i]); });
    const month = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)), out = [];
    by.forEach((l) => {
      l.sort((a, b) => a.date.localeCompare(b.date)); const z = l[l.length - 1], months = l.map((i) => month(i.date));
      const every = l.length > 1 ? months[1] - months[0] : 0; if (![1, 3, 6, 12].includes(every) || months.some((m, i) => i && m - months[i - 1] !== every) || month(today) - months[months.length - 1] > every) return;
      if (every > 1 && l.length < 3 && !["home", "deals", "health", "study"].includes(z.cat)) return; // twice in the same shop is no contract
      if (l.some((i) => Math.abs(i.cents - z.cents) > Math.abs(z.cents) * .1) || l.some((i) => { const a = +i.date.slice(8), b = +z.date.slice(8), d = Math.abs(a - b); return Math.min(d, 30 - d) > 5; })) return;
      out.push({ name: z.name, cents: -z.cents, cat: z.cat, day: Number(z.date.slice(8)), ...(every > 1 ? { every, from: z.date.slice(0, 7) } : {}) });
    });
    return out.sort((a, b) => b.cents - a.cents);
  }
  root.PaydialBank = { read, cents, day, kindOf, fresh, regular, isWage: (i) => WAGE.test(`${i.name} ${i.text}`) };
})(typeof window === "undefined" ? globalThis : window);
