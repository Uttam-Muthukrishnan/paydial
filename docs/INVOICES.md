# Invoices

For self-employed work only. A job with a client leaves the wage calculation; its unbilled shifts become an invoice.
Contents follow § 14 (4) UStG and § 34a UStDV. Clients in Germany only, with 19% VAT or the small-business exemption (§ 19 UStG).

| Way | Works | Kept where |
|---|---|---|
| Print or save as PDF | Now, for everyone | On the device only |
| Send with Mollie | After the setup below | In the person's own Mollie account; number, status and amounts also in Supabase |

Money goes from the client to the person's own Mollie account. Verdiento never holds or moves it.

## Turning on Mollie

1. Create a Mollie account, then Developers, Your apps, and create an app. Redirect address: `https://uttam-muthukrishnan.github.io/paydial/`
2. Supabase, SQL Editor: run `docs/sql/2026-12-invoices.sql`.
3. Supabase, Edge Functions, Secrets. Never put these in this repository or in a chat:
   - `MOLLIE_CLIENT_ID` and `MOLLIE_CLIENT_SECRET` from step 1
   - `MOLLIE_REDIRECT`: exactly the address from step 1
   - `TOKEN_KEY`: 32 random bytes in base64, for example from `openssl rand -base64 32`
4. Deploy from the project folder: `npx supabase functions deploy mollie --project-ref xhzirajhrmmambdspqvp`
5. In `config.js`, set `invoiceUrl` to `https://xhzirajhrmmambdspqvp.supabase.co/functions/v1/mollie`.
6. Try it. Everything runs in Mollie's test mode until the secret `MOLLIE_LIVE` is set to `yes`.

## To check in test mode before going live

- That Mollie accepts 0% VAT with the § 19 note for small businesses. Its documentation doesn't mention this case.
- That the PDF from Mollie shows the seller's name, address and tax number as § 14 UStG asks. They come from the Mollie account; the tax number is also in the note.
- That the numbers from Mollie and the PDF numbers (`RE-year-number`) stay two separate series.
- Structured e-invoices (XRechnung, ZUGFeRD, Peppol) aren't built. Between businesses they become compulsory step by step until 2028 (§ 27 (38) UStG); small businesses under § 19 are exempt from sending them.
- Lawyer and tax adviser: the invoice texts, the privacy section on Mollie, and whether passing invoices on needs any permission.
