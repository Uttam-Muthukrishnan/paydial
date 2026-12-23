# Verdiento security and data protection concept

This document describes how Verdiento (website, Android app and iPhone app) protects personal data. It maps each protection to the German and EU rules it serves. It is written so that a reviewer can check every claim against the code.

**Status:** December 2026. Prepared by the developer. This is **not** a legal opinion and **not** a certification. Before Verdiento is presented to an authority or a bank, have it reviewed by a data protection officer and a lawyer, and consider an independent penetration test (see "Open points").

## 1. What Verdiento processes

| Data | Where it is stored | Legal basis |
|---|---|---|
| Email address, password hash, sign-in times | Supabase Auth | Art. 6(1)(b) GDPR (contract) |
| Jobs, hourly rates, shifts, notes, pay schedules | Supabase database | Art. 6(1)(b) GDPR |
| Tax answers: marital status, children, **church membership**, health insurer | **Only on the user's device** | Art. 6(1)(b). Church membership is special-category data under Art. 9 GDPR, so it is never sent to a server. |
| Spending, bookings from statement files, regular payments, payslip figures, notices | **Only on the user's device**, encrypted (`vault.js`) | Art. 6(1)(b). The files themselves are not kept; account numbers are shortened. |
| Invoices and client details | **Only on the user's device**, encrypted, unless sent through Mollie | Art. 6(1)(b) GDPR |
| Offline copy, sign-in token, settings | Device storage (localStorage / app storage) | § 25(2) no. 2 TDDDG (strictly necessary): no consent banner needed |
| Server logs (IP address, time, file) | GitHub Pages and Supabase | Art. 6(1)(f) GDPR (secure operation) |

**Never processed:** location, contacts, photos, bank sign-in details, tax ID, advertising IDs, analytics or crash data.

## 2. Technical and organisational measures (Art. 32 GDPR)

### 2.1 Confidentiality

| Measure | Implementation | Where |
|---|---|---|
| Encryption in transit | HTTPS only. CSP `upgrade-insecure-requests`. Android blocks plain HTTP and trusts only the system certificate authorities, so user-installed certificates (interception proxies) are refused. iOS App Transport Security is on by default. | `index.html`, `android/.../network_security_config.xml` |
| Access control | Row-level security on every table (`auth.uid() = user_id`). The `anon` role has no table access. | `supabase.sql` |
| Least privilege | Signed-in accounts hold only select, insert, update and delete on three tables; tables added later start closed. | `supabase.sql`, `docs/sql/2026-12-hardening.sql` |
| Encryption at rest on the device | Tax details, invoices and all money data: AES-256-GCM with a random nonce for every write; the record's name and owner are authenticated, so records can't be swapped. The key is created in the browser as non-extractable. Optional extra password: the key is then wrapped with PBKDF2-HMAC-SHA-256, 600,000 rounds, and leaves memory when locked. | `vault.js` |
| Files opened by the user | Statements and payslips are read by our own small readers, on the device, with size and depth limits. No code in a file can run, and its text is only ever shown as text. | `bank.js`, `payslip.js` |
| Server functions | Requests are cut off at 60 KB while being read, whatever length they claim. | `supabase/functions/ask/shared.mjs` |
| Strong authentication | Confirmed email. Passwords of 8+ characters with letters and digits. Leaked passwords are refused through the Pwned Passwords k-anonymity check (only 5 hash characters leave the device). Optional TOTP two-step sign-in, which RLS enforces at `aal2`. | `app.js`, `supabase.sql` |
| Brute-force protection | Supabase Auth rate limits, plus lockouts on the device that survive a reload. Email codes expire. | `app.js` |
| Re-authentication | Changing the password, changing two-step sign-in and deleting the account all ask for the current password, and the TOTP code if enrolled. | `app.js` |
| Account takeover detection | Each device remembers its own sign-ins. When the server reports a newer sign-in that this device didn't make, the user is told and offered **Sign out everywhere**. | `app.js` (`checkSignIns`) |
| Device protection | Optional app lock: WebAuthn platform authenticator on the web, native Face ID / Touch ID / fingerprint / passcode in the apps. Locks after 1 minute away or 5 minutes without input. | `app.js` |
| Shoulder-surfing and app switcher | **Hide amounts** blurs every amount. The website blurs when hidden while the lock is on. The apps always show a cover in the app switcher (PrivacyScreen). | `app.js`, `style.css` |
| No third parties | All code and fonts are self-hosted. There are no ads, trackers, analytics or crash SDKs. supabase-js is pinned with a Subresource Integrity hash. | `vendor/`, CI check |
| Injection | A strict Content-Security-Policy allows only the site's own scripts and styles, with no inline code. User text is always inserted as text. CSV formula injection is neutralised. | `index.html`, `app.js` |
| Clickjacking | The app refuses to run inside a frame. Only the demo (made-up data, no account) may appear on Verdiento's own project page. | `app.js` |
| Backups | The Android app is excluded from cloud backup and device transfer, so the sign-in token isn't copied. | `android/.../data_extraction_rules.xml` |
| Assistant and website chat | Written answers are made on the device. For an optional AI answer, personal details are taken out on the device and again on the server, the exact text is shown first, and consent can be withdrawn. Messages that suggest distress are never sent. | `api/v1/privacy.js`, `docs/WEBSITE-CHAT.md` |
| Sensitive data minimisation | Art. 9 data (church membership) stays on the device. | `app.js` |

### 2.2 Integrity

- Database `CHECK` constraints and triggers enforce valid values, per-account limits and that every shift belongs to the user's own job.
- Changes go through an ordered outbox. Changes the server refuses are kept and shown to the user; they are never silently dropped.
- CI runs on every push and checks syntax, required files, the CSP, the SRI hash, that no secret keys are in the code, that no third-party fonts or scripts are loaded, the Impressum link, and the payroll test vectors.

### 2.3 Availability and resilience

- Works offline. Changes sync when the connection returns.
- A scheduled uptime check and keep-alive run against the live site and the database.

### 2.4 Data subject rights (Art. 15–21 GDPR)

- **Access and portability:** CSV export in Settings.
- **Erasure:** **Delete my account** in Settings removes the account and every entry (Apple 5.1.1(v), Google Play account deletion policy).
- **Rectification:** every entry can be edited.
- **Contact:** the Impressum and privacy policy in `legal.html`.

## 3. Rules this follows

| Rule | How |
|---|---|
| GDPR Art. 5, 25 (data minimisation, privacy by design and by default) | Minimal data; Art. 9 data only on the device; privacy features on by default; no tracking. |
| GDPR Art. 32 (security of processing) | Section 2. |
| GDPR Art. 28 (processors) | Supabase and GitHub. A data processing agreement with Supabase must be signed (see "Open points"). |
| GDPR Art. 44 ff. (transfers) | GitHub: EU-US Data Privacy Framework. Supabase: choose an EU region (Frankfurt). |
| TDDDG § 25 (device storage) | Only strictly necessary storage, so no consent banner. |
| DDG § 5, MStV § 18 (Impressum) | `legal.html#impressum` (owner's details still to be filled in). |
| BFSG / EN 301 549 / WCAG 2.1 AA (accessibility) | AA contrast in light and dark mode, keyboard use, screen reader labels, reduced motion and reduced transparency respected, Atkinson Hyperlegible font. |
| StBerG (tax advice) | Results are labelled as estimates, not tax advice. |
| BSI TR-02102 (cryptography) | TLS from GitHub Pages and Supabase. On the device: AES-256-GCM and PBKDF2 from the browser's own Web Crypto; no home-made algorithms. |
| ZAG § 1, § 34 (payment services) | No access to bank accounts: the user downloads a file and opens it. A direct connection would need a registered provider ([BANKING.md](BANKING.md)). |
| OWASP MASVS (mobile apps) | Storage (no backups), network (HTTPS only, system CAs), authentication (biometrics, re-authentication), privacy (no SDKs, app-switcher cover). |
| RFC 9116 | `/.well-known/security.txt` points to private vulnerability reporting. |

**What encryption on the device doesn't cover:** someone who can use the unlocked device and the signed-in app sees what the user sees. The app lock and the extra password for the money data are for that. Nothing in a browser protects against malware on the device itself.

## 4. Open points (owner)

0. **Database rights:** run `docs/sql/2026-12-hardening.sql` once in the Supabase SQL editor.
1. **Impressum:** fill in name, postal address and email in `legal.html`.
2. **Supabase:** confirm the project region (an EU region is preferred), sign the data processing agreement, and add the region to the privacy policy.
3. **SMTP:** send sign-in emails from your own domain with SPF, DKIM and DMARC, and an EU-based provider if possible.
4. **Review:** a data protection officer or lawyer should review `legal.html` and this concept.
5. **Penetration test:** an independent test before any official presentation, for example by a BSI-certified provider.
6. **Supabase Auth settings:** check minimum password length, leaked-password protection (Pro plan), rate limits, and session lifetime / inactivity timeout.
7. **iOS:** on a Mac, add `de.lproj/InfoPlist.strings` to the Xcode project, so the Face ID prompt is in German too.

## 5. Reporting vulnerabilities

Report privately through GitHub: **Security → Report a vulnerability**. See [SECURITY.md](../SECURITY.md) and `/.well-known/security.txt`.
