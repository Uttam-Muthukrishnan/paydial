// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// The invoice server's rules with a fake Mollie: no account, no network, no money. Run with: node tests/mollie.test.mjs
import assert from "node:assert/strict";
import { authorizeUrl, BadRequest, call, invoiceBody, MollieError, pickProfile, readInvoice, seal, tokens, unseal, view } from "../supabase/functions/mollie/core.mjs";
let n = 0; const check = async (name, f) => { try { await f(); } catch (e) { console.error(`FAIL  ${name}`); throw e; } n++; };
const id = "de300000-0000-4000-8000-000000000003";
const good = () => ({ id, jobId: id, shifts: [id], small: true, taxNo: "12/345/67890", term: 14, lines: [{ text: "1.12.2026, 18:00–21:00, 3 Std. à 40,00 €", cents: 12000 }], client: { type: "business", org: "Studio Nord GmbH", vat: "DE123456789", email: "rechnung@studio.example", street: "Hauptstr. 1", zip: "10115", city: "Berlin" } });
const bad = (change) => { const x = good(); change(x); assert.throws(() => readInvoice(x), BadRequest); };

await check("a valid invoice becomes Mollie's format", () => {
  const b = invoiceBody(readInvoice(good()), { profileId: "pfl_x", test: true });
  assert.equal(b.testmode, true); assert.equal(b.status, "issued"); assert.equal(b.paymentTerm, "14 days"); assert.equal(b.recipient.country, "DE");
  assert.deepEqual(b.lines, [{ description: good().lines[0].text, quantity: 1, vatRate: "0.00", unitPrice: { currency: "EUR", value: "120.00" } }]);
  assert.match(b.memo, /12\/345\/67890[\s\S]*§ 19 UStG/);
  const v = invoiceBody(readInvoice({ ...good(), small: false }), { profileId: "pfl_x", test: false });
  assert.ok(!("testmode" in v)); assert.equal(v.lines[0].vatRate, "19.00"); assert.doesNotMatch(v.memo, /§ 19/);
});
await check("anything wrong or missing is refused", () => {
  bad((x) => { x.client.email = "a@b"; }); bad((x) => { x.client.email = "a@b.de\nBcc: c@d.de"; }); bad((x) => { x.client.zip = "1011"; }); bad((x) => { x.client.vat = "DE12"; }); bad((x) => { delete x.client.vat; });
  bad((x) => { x.lines = []; }); bad((x) => { x.lines[0].cents = -1; }); bad((x) => { x.lines[0].cents = 1.5; }); bad((x) => { x.lines[0].text = "x".repeat(101); }); bad((x) => { x.lines = Array(101).fill(x.lines[0]); });
  bad((x) => { x.term = 1; }); bad((x) => { x.shifts = ["1"]; }); bad((x) => { delete x.shifts; }); bad((x) => { x.id = "1"; }); bad((x) => { x.taxNo = ""; }); bad((x) => { x.small = "yes"; }); bad((x) => { x.client = { ...x.client, type: "consumer" }; });
  assert.throws(() => readInvoice(null), BadRequest);
});
await check("extra fields never reach Mollie", () => { const b = JSON.stringify(invoiceBody(readInvoice({ ...good(), status: "paid", mandateId: "x", client: { ...good().client, locale: "xx", evil: 1 } }), { profileId: "p" })); assert.doesNotMatch(b, /mandate|evil|"xx"/); });
await check("states and links", () => {
  const m = { status: "pending-payment", invoiceNumber: "2026-1", totalAmount: { value: "142.80" }, issuedAt: "2026-12-22T10:00:00Z", dueAt: "2027-01-05T10:00:00Z", _links: { invoicePayment: { href: "https://www.mollie.com/pay/x" }, pdfLink: { href: "https://mollie.com.evil.example/x" } } };
  assert.deepEqual(view(m, { id, jobId: id, shifts: [id] }), { id, jobId: id, shifts: [id], no: "2026-1", status: "open", total: 14280, date: "2026-12-22", due: "2027-01-05", paidAt: null, pay: "https://www.mollie.com/pay/x", pdf: null });
  for (const [a, b] of [["paid", "paid"], ["overdue", "overdue"], ["issued", "open"], ["cancelled", "cancelled"], ["failed", "failed"], ["new-one", "open"]]) assert.equal(view({ status: a }, { id, jobId: id }).status, b);
});
await check("connecting asks only for invoices and the profile", () => {
  const u = new URL(authorizeUrl({ clientId: "app_x", redirect: "https://example.org/", state: "pdl-1", lang: "de" }));
  assert.equal(u.host, "my.mollie.com"); assert.equal(u.searchParams.get("scope"), "sales-invoices.read sales-invoices.write profiles.read"); assert.equal(u.searchParams.get("state"), "pdl-1");
  assert.equal(pickProfile({ _embedded: { profiles: [{ id: "pfl_a", status: "blocked" }, { id: "pfl_b", status: "verified" }] } }), "pfl_b"); assert.throws(() => pickProfile({}), BadRequest);
});
await check("requests carry the key that stops double sending; errors keep only the field", async () => {
  const seen = []; const f = (ok, status, body) => async (url, o) => { seen.push([url, o]); return { ok, status, json: async () => body }; };
  await call(f(true, 201, { id: "invoice_1" }), "sales-invoices", { method: "POST", token: "t", key: id, body: { a: 1 } });
  assert.equal(seen[0][0], "https://api.mollie.com/v2/sales-invoices"); assert.equal(seen[0][1].headers["idempotency-key"], id);
  await assert.rejects(call(f(false, 422, { field: "recipient.email", detail: "secret" }), "x", { token: "t" }), (e) => e instanceof MollieError && e.field === "recipient.email" && !/secret/.test(e.message));
  assert.deepEqual(await tokens(f(true, 200, { access_token: "a", refresh_token: "r" }), { clientId: "app_x", secret: "s", redirect: "u" }, { code: "c" }), { access: "a", refresh: "r" });
  await assert.rejects(tokens(f(true, 200, {}), { clientId: "a", secret: "s" }, { refresh: "r" }), MollieError);
});
await check("stored permissions are unreadable without the key and for anyone else", async () => {
  const key = btoa("k".repeat(32)), s = await seal("refresh-1", key, "me");
  assert.doesNotMatch(s, /refresh/); assert.equal(await unseal(s, key, "me"), "refresh-1");
  await assert.rejects(unseal(s, key, "you")); await assert.rejects(unseal(s, btoa("x".repeat(32)), "me")); await assert.rejects(seal("a", btoa("short"), "me"));
});
console.log(`${n} invoice server checks passed.`);
