// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// The rules of the "mollie" function, without network or database, so tests/mollie.test.mjs can check them.
export class BadRequest extends Error {}
const API = "https://api.mollie.com", SCOPES = "sales-invoices.read sales-invoices.write profiles.read";
const TERMS = [7, 14, 30, 45, 60, 90], UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const no = (what) => { throw new BadRequest(what); };
const text = (v, max, what, min = 1) => { const s = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : ""; if (s.length < min || s.length > max) no(what); return s; };
export const euros = (cents) => ({ currency: "EUR", value: (cents / 100).toFixed(2) });
export const readId = (v) => (typeof v === "string" && UUID.test(v) ? v : no("id"));

// Takes only what an invoice needs from the request and checks every part. Clients in Germany only:
// other countries have their own VAT rules, which Verdiento doesn't know.
export function readInvoice(x) {
  if (!x || typeof x !== "object") no("invoice");
  const c = x.client || {}, business = c.type === "business", email = text(c.email, 200, "email");
  if (!/^[^\s@<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) no("email");
  const client = { type: business ? "business" : "consumer", email, streetAndNumber: text(c.street, 100, "street"), postalCode: text(c.zip, 5, "zip"), city: text(c.city, 60, "city"), country: "DE", locale: "de_DE" };
  if (!/^\d{5}$/.test(client.postalCode)) no("zip");
  if (business) {
    client.organizationName = text(c.org, 100, "org");
    if (c.vat) client.vatNumber = /^DE\d{9}$/.test(c.vat) ? c.vat : no("vat"); else client.organizationNumber = text(c.reg, 40, "vat");
  } else { client.givenName = text(c.given, 50, "given", 2); client.familyName = text(c.family, 50, "family", 2); }
  if (!Array.isArray(x.lines) || !x.lines.length || x.lines.length > 100) no("lines");
  const lines = x.lines.map((l) => ({ description: text(l && l.text, 100, "lines"), cents: Number.isInteger(l.cents) && l.cents > 0 && l.cents <= 1_000_000 ? l.cents : no("lines") }));
  if (lines.reduce((a, l) => a + l.cents, 0) > 5_000_000) no("lines");
  if (typeof x.small !== "boolean") no("small");
  if (!Array.isArray(x.shifts) || x.shifts.length > 100) no("shifts");
  return { id: readId(x.id), jobId: readId(x.jobId), shifts: x.shifts.map(readId), client, lines, small: x.small, taxNo: text(x.taxNo, 30, "taxNo"), term: TERMS.includes(x.term) ? x.term : no("term") };
}

// One line per shift, so the client sees the day and the hours. Mollie counts whole pieces only, so each shift is one piece.
export function invoiceBody(v, { profileId, test }) {
  const rate = v.small ? "0.00" : "19.00";
  return {
    ...(test ? { testmode: true } : {}), profileId, currency: "EUR", status: "issued", vatScheme: "standard", vatMode: "exclusive", paymentTerm: `${v.term} days`,
    recipientIdentifier: v.jobId, recipient: v.client,
    lines: v.lines.map((l) => ({ description: l.description, quantity: 1, vatRate: rate, unitPrice: euros(l.cents) })),
    memo: `Steuernummer / USt-IdNr.: ${v.taxNo}${v.small ? "\nSteuerbefreiung für Kleinunternehmer gemäß § 19 UStG." : ""}`,
    emailDetails: { subject: "Ihre Rechnung", body: "Guten Tag,\n\nhier ist Ihre Rechnung. Sie können sie direkt online bezahlen.\n\nVielen Dank und freundliche Grüße" },
    metadata: { paydial: v.id },
  };
}

// Mollie's many states become the four a person needs.
const STATUS = { paid: "paid", overdue: "overdue", expired: "overdue", cancelled: "cancelled", "payment-reversed": "open", failed: "failed" };
const day = (s) => (typeof s === "string" ? s.slice(0, 10) : null);
const link = (l) => { try { const u = new URL(l.href); return u.protocol === "https:" && /(^|\.)mollie\.com$/.test(u.hostname) ? u.href : null; } catch { return null; } };
export function view(m, { id, jobId, shifts = [] }) {
  const l = m._links || {}, cents = (a) => Math.round(Number(a && a.value) * 100) || 0;
  return { id, jobId, shifts, no: m.invoiceNumber || null, status: STATUS[m.status] || "open", total: cents(m.totalAmount), date: day(m.issuedAt || m.createdAt), due: day(m.dueAt), paidAt: day(m.paidAt), pay: link(l.invoicePayment), pdf: link(l.pdfLink) };
}

export const authorizeUrl = ({ clientId, redirect, state, lang }) => "https://my.mollie.com/oauth2/authorize?" + new URLSearchParams({ client_id: clientId, redirect_uri: redirect, state, scope: SCOPES, response_type: "code", approval_prompt: "auto", locale: lang === "de" ? "de_DE" : "en_US" });

export class MollieError extends Error { constructor(status, field) { super(`Mollie ${status}`); this.status = status; this.field = field; } }
export async function call(fetcher, path, { method = "GET", token, body, key } = {}) {
  const r = await fetcher(`${API}/v2/${path}`, { method, signal: AbortSignal.timeout(12000), headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}), ...(key ? { "idempotency-key": key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new MollieError(r.status, typeof data.field === "string" ? data.field.slice(0, 60) : undefined);
  return data;
}
export async function tokens(fetcher, { clientId, secret, redirect }, grant) {
  const r = await fetcher(`${API}/oauth2/tokens`, { method: "POST", signal: AbortSignal.timeout(12000), headers: { authorization: `Basic ${btoa(`${clientId}:${secret}`)}`, "content-type": "application/json" },
    body: JSON.stringify(grant.code ? { grant_type: "authorization_code", code: grant.code, redirect_uri: redirect } : { grant_type: "refresh_token", refresh_token: grant.refresh }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token || !d.refresh_token) throw new MollieError(r.status);
  return { access: d.access_token, refresh: d.refresh_token };
}
export const pickProfile = (d) => { const l = (d && d._embedded && d._embedded.profiles) || [], p = l.find((x) => x.status === "verified") || l[0]; return p && /^pfl_\w+$/.test(p.id) ? p.id : no("profile"); };

// Stored tokens are encrypted, so a copy of the database alone opens nobody's Mollie account. Bound to the person: a token moved to another row won't open.
const b64 = (u) => btoa(String.fromCharCode(...u)), raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const keyOf = (k) => { const bytes = raw(k); if (bytes.length !== 32) throw new Error("TOKEN_KEY must be 32 bytes"); return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]); };
export async function seal(plain, key, owner) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), enc = new TextEncoder();
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(owner) }, await keyOf(key), enc.encode(plain));
  return `${b64(iv)}.${b64(new Uint8Array(c))}`;
}
export async function unseal(sealed, key, owner) {
  const [iv, c] = sealed.split(".").map(raw);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(owner) }, await keyOf(key), c));
}
