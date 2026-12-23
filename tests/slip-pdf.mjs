// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// A payslip as temp-work agencies print it, as a PDF: hours, overtime, holiday, time account and night bonus one below the other,
// the year's values in a last column, rates in per cent in a box at the top, "Arbeitslosenvers." and "Gesetzl. Netto" cut short,
// a minus sign after the number. Every name and number is made up.
import { deflateSync } from "node:zlib";
export const de = (v) => v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."), r2 = (n) => Math.round(n * 100 + 1e-6) / 100;

export function page(items) {
  const esc = (s) => [...s].map((c) => { const k = c === "€" ? 0x80 : c.charCodeAt(0); return k > 126 || "()\\".includes(c) ? "\\" + k.toString(8).padStart(3, "0") : c; }).join("");
  const data = deflateSync(Buffer.from(items.map(([x, y, z, t]) => `BT /F1 ${z} Tf ${x} ${y} Td (${esc(t)}) Tj ET`).join("\n"), "latin1"));
  return new Uint8Array(Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`), data, Buffer.from("\nendstream\nendobj\n5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF")]));
}
const right = (x, y, z, t) => [x - t.length * z * .52, y, z, t];

/** d: { firm, month: "2026-11", lines: [[label, hours, rate]] (hours below zero go to the time account), free, off: { health, pension, unemployment, care, wageTax }, account } */
export function tempSlip(d) {
  const [y0, m0] = d.month.split("-").map(Number), name = new Date(y0, m0 - 1, 1).toLocaleDateString("de-DE", { month: "long" }), last = new Date(y0, m0, 0).getDate(), two = String(m0).padStart(2, "0");
  const time = d.lines.map(([a, n, r]) => [a, n, r, r2(n * r)]), gross = r2(time.reduce((a, x) => a + x[3], 0)), taxed = r2(gross - d.free), off = Object.values(d.off).reduce((a, b) => a + b, 0), net = r2(gross - off), rest = d.lines[0][2], year = (v) => de(v * 1.6 + 7.13);
  const it = [[75, 760, 18, "Entgeltabrechnung"], [76, 735, 7.5, `Im ${name} ${y0}`], [455, 765, 7.5, "Datum:"], [485, 765, 7.5, `05.${two}.${y0}`], [455, 754, 7.5, "Seite:"], [324, 717, 9, "Persönliche / Organisatorische Daten"]];
  [["Personalnr.:", "10000007", "Geburtsdatum:", "01.02.2000"], ["Kostenstelle:", "100200", "Eintritt:", `01.${two}.${y0 - 1}`], ["Std.lohn § 3b:", de(rest + .1), "Austritt:", ""], ["Steuerklasse:", "1", "Kinderfreibetr.:", "0,0"], ["Faktor:", "0,000", "Jahresfreibetr.:", "0,00"], ["Konfession AN/EG:", "--/", "Monatsfreibetr.:", "0,00"], ["Steuertage:", "30,00", "Jahreshinzbetr.:", "0,00"], ["Basistarif Priv. SV:", "0,00", "Monatshinzbetr.:", "0,00"], ["SteuerID:", "00000000000", "KV-Prozentsatz:", "8,750 %"], ["RV-Nr.:", "00000000X000", "RV-Prozentsatz:", "9,30 %"], ["Krankenk.:", "Musterkasse", "AV-Prozentsatz:", "1,30 %"], ["DEÜV-Schlüssel:", "1111", "PV-Prozentsatz:", "2,4000 %"], ["SV-Tage:", "30,00", "Elt./PV-Ki./Midi/Mfb.:", "N/0//"]]
    .forEach(([a, b, c, e], i) => { const y = 704 - i * 11; it.push([325, y, 7, a], right(430, y, 7, b), [432, y, 7, c]); if (e) it.push(right(536, y, 7, e)); });
  it.push([72, 678, 6, `${d.firm}, Musterstraße 1, 12345 Musterstadt`], [72, 663, 9, "Herrn"], [72, 649, 9, "Max Muster"], [72, 636, 9, "Musterweg 2"], [72, 622, 9, "12345 Musterstadt"], [72, 596, 8.5, "PERSÖNLICH / VERTRAULICH"], [72, 581, 8.5, `Für den Zeitraum 01.${two}. bis ${last}.${two}.${y0}:`]);
  let y = 545; it.push([68, y, 7, "Lohnart"], [217, y, 7, "Kennz."], [260, y, 7, "Für"], [294, y, 7, "Anzahl"], [341, y, 7, "Betrag/E."], [407, y, 7, "Zusatz"], [464, y, 7, "Betrag"], [503, y, 7, d.yearHead || "Jahreswert"]);
  const head = (t) => { y -= 25; it.push([68, y, 9.5, t]); y -= 15; };
  head("Zeitbezüge"); time.forEach(([a, n, r, s]) => { it.push([68, y, 7, a], [218, y, 7, "LSG"], right(316, y, 7, de(Math.abs(n))), right(372, y, 7, de(r)), right(484, y, 7, de(Math.abs(s)))); if (n < 0) it.push([318, y, 7, "-"], [486 + (d.wide || 0), y, 7, "-"]); y -= 8.7; });
  head("Bruttoentgelt"); it.push([66, y, 7, "Gesamtbrutto (EBeschV)"], right(486, y, 7, de(gross)), right(544, y, 7, year(gross))); y -= 8.6;
  ["Steuerbrutto, lfd.", "KV-Brutto, lfd.", "RV-Brutto, lfd.", "AV-Brutto, lfd.", "PV-Brutto, lfd."].forEach((a, i) => { const v = i && d.insuredAll ? gross : taxed; it.push([66, y, 7, a], right(429, y, 7, de(v)), right(545, y, 7, year(v))); y -= 8.6; });
  head("Gesetzliche Abzüge"); [["Lohnsteuer, lfd.", "wageTax"], ["Krankenversicherung, lfd.", "health"], ["Rentenversicherung, lfd.", "pension"], ["Arbeitslosenvers., lfd.", "unemployment"], ["Pflegeversicherung, lfd.", "care"]].forEach(([a, k]) => { if (!d.off[k]) return; it.push([64, y, 7, a], right(489, y, 7, de(d.off[k])), right(546, y, 7, year(d.off[k]))); y -= 9; });
  head("Netto"); it.push([62, y, 7, "Gesetzl. Netto (EBeschV)"], right(490, y, 7, de(net))); y -= 18;
  head("Zahlungen"); it.push([90, y, 7, "Überweisung"], right(489, y, 7, de(net)), [497, y, 7, "EUR"]); y -= 12; it.push([90, y, 7, "Bankverbindung: Musterbank in  IBAN: DE00 0000 0000 0000 0000 00"]);
  if (d.account) { y -= 50; it.push([86, y, 8.5, "Zeitkonto alt"], [228, y, 8.5, "Aufbau"], [356, y, 8.5, "Abbau"], [463, y, 8.5, "Zeitkonto neu"]); y -= 18; it.push(...d.account.map((v, i) => [[109, 237, 363, 489][i], y, 7, v.toFixed(2)])); }
  it.push([134, y - 32, 7, "Kennzeichen: (E)inmalzahlung, (L)ohnsteuer-, (S)V-pflichtig, (G)esamtbrutto, (Z)V-pfl. Brutto"]);
  return { pdf: page(it), gross, taxed, net };
}
