// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Account statements as different banks write them, all made up. node tests/bank.test.mjs
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import "../bank.js";
const { read, cents, day, kindOf, fresh, regular } = globalThis.PaydialBank, enc = new TextEncoder();
let n = 0; const check = async (name, fn) => { await fn(); n++; };
const short = (r) => r.items.map((i) => [i.date, i.cents, i.name]);
const latin = (s) => Uint8Array.from(s, (c) => (c === "€" ? 0x80 : c.charCodeAt(0)));

await check("amounts and dates", () => {
  for (const [a, b] of [["1.234,56", 123456], ["-1,234.56", -123456], ["1234,5", 123450], ["12,00-", -1200], ["+3,00 €", 300], ["1.234", 123400], ["12.345.678,90", 1234567890], ["0,01", 1], ["−5,20", -520], ["1,234", 123400], ["7", 700], ["12.50", 1250], ["", null], ["offen", null], ["1e5", null]]) assert.equal(cents(a), b, a);
  for (const [a, b] of [["31.12.2026", "2026-12-31"], ["1.2.26", "2026-02-01"], ["2026-12-31T10:00:00", "2026-12-31"], ["31/12/2026", "2026-12-31"], ["31.02.2026", null], ["offen", null]]) assert.equal(day(a), b, a);
});
await check("Sparkasse (CSV-CAMT, Windows letters)", async () => {
  const r = await read(latin('"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"\r\n"DE12500105170648489890";"30.11.26";"30.11.26";"GEHALT/RENTE";"Lohn November DE12 5001 0517 0648 4898 90";"";"";"";"";"";"";"Buchhandlung Müller";"DE12500105170648489890";"X";"789,75";"EUR";"Umsatz gebucht"\r\n"DE1";"01.12.26";"01.12.26";"DAUERAUFTRAG";"Miete ""Dezember""; WG";"";"";"";"";"";"";"Hausverwaltung";"";"";"-420,00";"EUR";"Umsatz gebucht"\r\n'));
  assert.deepEqual(short(r), [["2026-11-30", 78975, "Buchhandlung Müller"], ["2026-12-01", -42000, "Hausverwaltung"]]);
  assert.doesNotMatch(JSON.stringify(r), /5001|0648/); assert.match(r.items[1].text, /Miete "Dezember"; WG/); assert.deepEqual(r.items.map(kindOf), ["wage", "home"]);
});
await check("DKB: payer and payee in two columns, lines before the table", async () => {
  const r = await read(enc.encode('\ufeff"Girokonto";"DE00"\n""\n"Kontostand vom 20.12.2026:";"1.204,11 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID"\n"18.12.26";"18.12.26";"Gebucht";"Alex";"REWE Markt";"Einkauf";"Ausgang";"";"-23,45";""\n"17.12.26";"17.12.26";"Gebucht";"Café Linden";"Alex";"Vergütung 11/26";"Eingang";"";"312";""\n'));
  assert.deepEqual(short(r), [["2026-12-18", -2345, "REWE Markt"], ["2026-12-17", 31200, "Café Linden"]]); assert.deepEqual(r.items.map(kindOf), ["food", "wage"]);
});
await check("ING, comdirect, Deutsche Bank, N26, Revolut, Volksbank", async () => {
  const files = {
    ing: 'Umsatzanzeige;Datei erstellt am: 20.12.2026\n\nIBAN;DE00\nSaldo;1.000,00;EUR\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n19.12.2026;19.12.2026;Vodafone GmbH;Lastschrift;Rechnung;1.000,00;EUR;-19,99;EUR\n',
    comdirect: ';\n"Umsätze Girokonto";"Zeitraum: 30 Tage";\n"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";\n"offen";"--";"Karte";"Laden";"-9,00";\n"19.12.2026";"19.12.2026";"Lastschrift / Belastung";"Auftraggeber: Vodafone GmbH Buchungstext: Rechnung";"-19,99";\n"Alter Kontostand";"1.000,00 EUR";\n',
    db: 'Umsätze;;;\nBuchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN;BIC;Soll;Haben;Währung\n19.12.2026;19.12.2026;SEPA-Lastschrift;Vodafone GmbH;Rechnung;;;-19,99;;EUR\nKontostand;19.12.2026;;;1.000,00;EUR\n',
    n26: '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n2026-12-19,2026-12-19,"Vodafone GmbH",,"Direct Debit",Rechnung,"Main Account",-19.99,,,\n',
    revolut: "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2026-12-18 10:00:00,2026-12-19 10:00:00,Vodafone GmbH,-19.99,0.00,EUR,COMPLETED,10.00\nCARD_PAYMENT,Current,2026-12-18 10:00:00,2026-12-19 10:00:00,Shop,-5.00,0.00,EUR,REVERTED,10.00\n",
    vr: "Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung\nGiro;DE00;X;VR;19.12.2026;19.12.2026;Vodafone GmbH;DE00;X;Basislastschrift;Rechnung;-19,99;EUR;100,00\n",
  };
  for (const k in files) { const r = await read(enc.encode(files[k])); assert.deepEqual(r.items.map((i) => [i.date, i.cents]), [["2026-12-19", -1999]], k); assert.match(`${r.items[0].name} ${r.items[0].text}`, /Vodafone/, k); assert.equal(kindOf(r.items[0]), "deals", k); assert.equal(r.items[0].currency, "EUR", k); }
  assert.equal((await read(enc.encode(files.revolut))).skipped, 1);
});
const ntry = (amt, ind, name, text, more = "") => `<ns:Ntry><ns:Amt Ccy="EUR">${amt}</ns:Amt><ns:CdtDbtInd>${ind}</ns:CdtDbtInd><ns:Sts><ns:Cd>BOOK</ns:Cd></ns:Sts><ns:BookgDt><ns:Dt>2026-12-19</ns:Dt></ns:BookgDt><ns:NtryDtls>${more || `<ns:TxDtls><ns:RltdPties><ns:Dbtr><ns:Pty><ns:Nm>${ind === "CRDT" ? name : "Alex"}</ns:Nm></ns:Pty></ns:Dbtr><ns:Cdtr><ns:Pty><ns:Nm>${ind === "DBIT" ? name : "Alex"}</ns:Nm></ns:Pty></ns:Cdtr></ns:RltdPties><ns:RmtInf><ns:Ustrd>${text}</ns:Ustrd></ns:RmtInf></ns:TxDtls>`}</ns:NtryDtls></ns:Ntry>`;
const xml = `<?xml version="1.0" encoding="UTF-8"?><ns:Document xmlns:ns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><ns:BkToCstmrStmt><ns:Stmt>${ntry("789.75", "CRDT", "Buchhandlung &amp; Söhne", "Lohn 11/2026")}${ntry("49.00", "DBIT", "BVG", "Deutschlandticket")}${ntry("30.00", "DBIT", "", "", '<ns:TxDtls><ns:Amt Ccy="EUR">10.00</ns:Amt><ns:CdtDbtInd>DBIT</ns:CdtDbtInd><ns:RltdPties><ns:Cdtr><ns:Nm>A</ns:Nm></ns:Cdtr></ns:RltdPties></ns:TxDtls><ns:TxDtls><ns:Amt Ccy="EUR">20.00</ns:Amt><ns:RltdPties><ns:Cdtr><ns:Nm>B</ns:Nm></ns:Cdtr></ns:RltdPties></ns:TxDtls>')}</ns:Stmt></ns:BkToCstmrStmt></ns:Document>`;
const want = [["2026-12-19", 78975, "Buchhandlung & Söhne"], ["2026-12-19", -4900, "BVG"], ["2026-12-19", -1000, "A"], ["2026-12-19", -2000, "B"]];
await check("CAMT.053, with a collective booking", async () => { const r = await read(enc.encode(xml)); assert.equal(r.kind, "CAMT"); assert.deepEqual(short(r), want); assert.deepEqual(r.items.slice(0, 2).map(kindOf), ["wage", "travel"]); });
await check("the same, zipped", async () => {
  const name = enc.encode("a.xml"), raw = enc.encode(xml), z = deflateRawSync(raw), u16 = (v) => [v & 255, v >> 8], u32 = (v) => [...u16(v & 65535), ...u16(v >>> 16)];
  const local = [...u32(0x04034b50), ...u16(20), 0, 0, ...u16(8), 0, 0, 0, 0, 0, 0, 0, 0, ...u32(z.length), ...u32(raw.length), ...u16(name.length), 0, 0, ...name, ...z];
  const central = [...u32(0x02014b50), ...u16(20), ...u16(20), 0, 0, ...u16(8), 0, 0, 0, 0, 0, 0, 0, 0, ...u32(z.length), ...u32(raw.length), ...u16(name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...name];
  const end = [...u32(0x06054b50), 0, 0, 0, 0, ...u16(1), ...u16(1), ...u32(central.length), ...u32(local.length), 0, 0];
  assert.deepEqual(short(await read(Uint8Array.from([...local, ...central, ...end]))), want);
});
await check("MT940", async () => {
  const r = await read(enc.encode(":20:STARTUMS\r\n:25:10010010/123\r\n:28C:0\r\n:60F:C261130EUR1000,00\r\n:61:2612191219CR789,75N062NONREF\r\n:86:166?00GUTSCHRIFT?20EREF+123?21SVWZ+Lohn November?30X?31DE00?32Buchhandlung ?33Linden\r\n:61:2612201220DR49,00N005NONREF\r\n:86:105?00LASTSCHRIFT?20SVWZ+Deutschland?21ticket?32BVG\r\n:62F:C261220EUR1740,75\r\n-"));
  assert.deepEqual(short(r), [["2026-12-19", 78975, "Buchhandlung Linden"], ["2026-12-20", -4900, "BVG"]]); assert.equal(r.items[1].text, "Deutschlandticket");
});
await check("overlapping statements count once, real twins twice", () => {
  const a = { date: "2026-12-19", cents: -250, name: "Mensa", text: "" }, first = fresh([a, a], []);
  assert.equal(first.length, 2); assert.equal(fresh([a, a], first.map((i) => i.mark)).length, 0); assert.equal(fresh([a, a, a], first.map((i) => i.mark)).length, 1);
});
await check("regular payments are found, others not", () => {
  const i = (date, c, name, cat = "deals") => ({ date, cents: c, name, cat }), l = [i("2026-10-05", -1099, "Spotify"), i("2026-11-05", -1099, "Spotify"), i("2026-12-04", -1099, "Spotify"), i("2026-11-02", -2000, "Zalando", "shop"), i("2026-11-20", -4000, "Zalando", "shop"), i("2026-08-01", -500, "Alt"), i("2026-09-01", -500, "Alt"), i("2026-11-01", -42000, "Miete 11/26", "home"), i("2026-12-01", -42000, "Miete 12/26", "home")];
  assert.deepEqual(regular(l, "2026-12-23").map((r) => [r.name, r.cents, r.day]), [["Miete 12/26", 42000, 1], ["Spotify", 1099, 4]]);
});
await check("the balance is read where the bank gives one", async () => {
  const cam = xml.replace("<ns:Stmt>", '<ns:Stmt><ns:Bal><ns:Tp><ns:CdOrPrtry><ns:Cd>PRCD</ns:Cd></ns:CdOrPrtry></ns:Tp><ns:Amt Ccy="EUR">1.00</ns:Amt><ns:CdtDbtInd>CRDT</ns:CdtDbtInd><ns:Dt><ns:Dt>2026-12-01</ns:Dt></ns:Dt></ns:Bal><ns:Bal><ns:Tp><ns:CdOrPrtry><ns:Cd>CLBD</ns:Cd></ns:CdOrPrtry></ns:Tp><ns:Amt Ccy="EUR">512.30</ns:Amt><ns:CdtDbtInd>DBIT</ns:CdtDbtInd><ns:Dt><ns:Dt>2026-12-19</ns:Dt></ns:Dt></ns:Bal>');
  assert.deepEqual((await read(enc.encode(cam))).balance, { cents: -51230, date: "2026-12-19" }); assert.equal((await read(enc.encode(xml))).balance, null);
  assert.deepEqual((await read(enc.encode(":20:X\r\n:60F:C261130EUR10,00\r\n:61:2612191219CR789,75N062NONREF\r\n:86:166?00GUTSCHRIFT?32BVG\r\n:62F:C261220EUR799,75\r\n-"))).balance, { cents: 79975, date: "2026-12-20" });
  assert.deepEqual((await read(enc.encode('"Girokonto";"DE00"\n"Kontostand vom 20.12.2026:";"1.234,56 €"\n\n"Buchungsdatum";"Zahlungsempfänger*in";"Betrag (€)"\n"19.12.26";"BVG";"-49,00"\n'))).balance, { cents: 123456, date: "2026-12-20" });
});
await check("payments every three months or once a year", () => {
  const i = (date, c, name, cat = "deals") => ({ date, cents: c, name, cat }), l = [i("2026-05-16", -5508, "Rundfunk ARD", "home"), i("2026-08-15", -5508, "Rundfunk ARD", "home"), i("2026-11-15", -5508, "Rundfunk ARD", "home"), i("2025-11-20", -8990, "Haftpflicht Versicherung"), i("2026-11-20", -8990, "Haftpflicht Versicherung"), i("2026-08-02", -5000, "Schuhhaus", "shop"), i("2026-11-02", -5000, "Schuhhaus", "shop")];
  assert.deepEqual(regular(l, "2026-12-23").map((r) => [r.name, r.every, r.from]), [["Haftpflicht Versicherung", 12, "2026-11"], ["Rundfunk ARD", 3, "2026-11"]]);
});
await check("other files are refused with a reason", async () => {
  for (const [t, code] of [["%PDF-1.7", "pdf"], ["", "empty"], ["hello;world\n1;2", "columns"], ["Datum;Betrag\n", "empty"], ["<?xml version='1.0'?><svg/>", "unknown"]]) await assert.rejects(() => read(enc.encode(t)), (e) => e.code === code, t);
  await assert.rejects(() => read(new Uint8Array(11 * 1024 * 1024)), (e) => e.code === "big");
  const r = await read(enc.encode('Datum;Betrag;Verwendungszweck\n01.12.2026;-5,00;"<img src=x onerror=alert(1)>\u202e"\n')); assert.equal(r.items[0].text, "<img src=x onerror=alert(1)>"); // shown as text only, never as HTML
});
console.log(`${n} bank statement checks passed.`);
