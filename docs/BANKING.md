# Bank accounts: what works today, and what automatic alerts need

## Today: statement files, for every bank

The user downloads the bookings at their own bank and opens the file in Verdiento (**Money → Read a bank statement**). `bank.js` reads:

| Format | From |
|---|---|
| CSV | nearly every German bank; the columns are found by their names |
| CAMT.052 / CAMT.053 (XML, also zipped) | Sparkassen, Volksbanken and most business accounts |
| MT940 (.sta) | the older format, still offered by many banks |

The file is read on the device and never sent. Verdiento asks for no bank password and no TAN. Reading the same bookings again doesn't count them twice. From the file it recognises pay, compares it with the calculation, finds payments that come back every month and tells the user about both.

Because nothing connects to the bank, Verdiento learns about a payment **when the file is opened**, not at the moment the money moves. The exception is the iPhone app: there the phone itself can pass on each payment ([PAYMENTS.md](PAYMENTS.md)).

## Automatic: what an instant "money has arrived" needs

Reading someone's account through the bank's interface is an *account information service*. In Germany it needs a registration with BaFin (§ 34 ZAG), with a business plan and liability cover (§ 36 ZAG). BaFin decides within three months of a complete application. There are two ways:

1. **Use a registered provider.** The provider holds the registration and the user signs in on the provider's own page. This is the realistic first step.
2. **Register yourself.** Only worth it once there are many users.

Offers read on 23 December 2026 (net prices, please confirm before signing anything):

| Provider | What was on their page |
|---|---|
| [finAPI](https://www.finapi.io/en/prices/) | Access B2C €60 a month for up to 200 users, plus account information including their own sign-in page €200 a month for customers without their own licence. One automatic update a day is included, up to four a day for €20 more. 30-day free sandbox. |
| [BANKSapi](https://banksapi.de/en/about-us/) | From €200 a month, 36-month term |
| [Enable Banking](https://enablebanking.com/) | Prices not compared yet |

Two things to know before deciding:

- **"Instant" is limited by the update rate.** With a few automatic updates a day, an alert comes within hours, not seconds. Some banks send their own push message at once; Verdiento can't be faster than the bank's interface.
- **Whether an app without its own licence may use a provider this way is the provider's statement.** Have a lawyer confirm it in writing before the first real user.

### Steps, in this order

1. Owner: company or sole trader with a complete legal notice, then a contract with a provider and a data processing agreement.
2. Owner: put the provider's keys into Supabase as secrets. They never go into the website's files or into a chat.
3. Developer: a server function that starts the provider's sign-in page, fetches new bookings and hands them to the app. The app already has everything after that step: recognising pay, categories, comparison, notices. New bookings go through the same `bank.js` → `money.js` path as a file.
4. Developer: push messages for the phone apps (Apple and Google) and the website, and the text for the privacy policy.
5. A test in the provider's sandbox, then a small group of real users.

## Where notices appear today

| | While Verdiento is open | While it is closed |
|---|---|---|
| Website | in the app, and as a device notification if allowed | no |
| Android and iPhone app | the same | paydays and regular payments, planned on the phone |
