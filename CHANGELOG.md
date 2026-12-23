# Changelog

Notable changes to Verdiento (and, before the split, Punchcard). Dates are UTC.

## Unreleased: Verdiento

### Corrected with a real payslip layout (temp work)
- Payslips with a column for the year, rates in per cent, cut-short names ("Arbeitslosenvers.", "Gesetzl. Netto") and a minus sign after the number are read correctly
- The report shows what the gross is made of: hours, overtime, holiday, bonuses and the time account, with the hours that are worked but not paid yet
- Shifts are compared with the pay for hours worked. Holiday, bonuses and the time account no longer look like a mistake
- Tax-free night, Sunday and holiday bonuses are left out when tax and insurance are worked out again
- Full contributions in the midijob range are recognised and explained, with the difference in euros and a question for the payroll office. Whoever regularly earns more can say so per job
- Midijob: the care insurance surcharge for people without children is taken from the total base (about 2 € a month more than before), and every part of a contribution is rounded on its own
- The midijob rule is cited correctly: § 20 (2a) SGB IV

### All in one: payments, planning, taxes
- Account balance that counts along with every payment, pay and regular payment. Statement files make it exact again
- Payments as they happen: the iPhone app takes them from Apple Pay and from the bank's own notifications through Shortcuts and says at once what's left. Refunds find their purchase. Nothing is counted twice (docs/PAYMENTS.md)
- The next 60 days on the account, with the tightest day
- Contracts with notice deadlines, yearly cost, price rises and a ready cancellation letter
- Savings goals, limits for single categories, payments every three, six or twelve months, search in all entries
- Shared bills with as few transfers as possible and a QR code for the banking app
- Tax return estimate for the year with the steps, deadlines and where to enter what
- Calculators: can I afford this, hours needed for a net amount, loans, savings, VAT
- All accounts in one total

### Stronger still
- The money data opens with a fingerprint or face through the device's security chip. Wrong passwords have to wait longer and longer
- Encrypted backup of everything that exists only on the device, and restoring it on another one
- Notifications show no names or amounts unless switched on
- Security check in the app, and a self-check against the BSI guideline for finance apps (docs/SECURITY-CONCEPT.md)
- The iPhone's Face ID question is in German and uses the right name

### Money: spending, statements, payslips
- What's left until the end of the month, live: pay that arrived or is on its way, other income, spending and regular payments still to come. With categories, a budget and quick entry
- Read a statement file from any bank (CSV, CAMT.052/053, MT940), on the device. Pay is recognised and compared with the calculation, monthly payments are found, nothing is counted twice. No bank password, no TAN. What automatic alerts need: docs/BANKING.md
- Upload a payslip as a PDF: each deduction is worked out again, compared, explained with its law, with the likely reason for a difference and the shift that may be missing. A question for the payroll office can be copied
- Reports for a month or a payslip, on the screen, on paper or as a PDF
- Notices: pay that arrived or is missing, paydays, payments due tomorrow, budget. The phone apps announce paydays and payments while closed
- Minijobs without a pension contribution (opted out) are calculated correctly

### Stronger protection
- Tax details, invoices and all money data are encrypted on the device (AES-256, key can't be read out). Data from earlier versions moves over by itself. An extra password for the money data is possible
- The app lock also closes after five minutes without input
- Server functions stop reading requests that are too long; `docs/sql/2026-12-hardening.sql` takes away database rights the app never uses

### New name, logo and look
- The app is called Verdiento, from "verdient" (earned) and "Konto" (account). Logo: two slices of the month dial opened to a V, holding a coin
- New design for the app: a dashboard on a 12-column grid for computers, a side bar for tablets, a bar at the bottom for phones. Dark at first, light with one tap
- New on the dashboard: the way to the next payday day by day, how the month adds up compared with the last one, a day track for every shift, shifts by job, and questions to try
- `verdiento/about/`: the project website in the same design. `wannetto/about/` leads there; its files are kept as the tag `wannetto-backup`. `about/` is unchanged
- Colours: black, white and gold, the same in the app, the website, the logo, the icons and the store pictures. The first version in violet, lilac and orange is kept as the tag `verdiento-violet`
- New app icons, start screens and notification icon for Android and iPhone, and pictures for both stores in German and English (`node scripts/store-pictures.mjs`)

### Smoother movement
- Website: only what is on the screen moves, everything else rests. The app in the phone starts while the opening is being read, not in the middle of scrolling. Movements run at the same speed on every screen
- App: on a phone, sheets follow the finger and close when pulled down, and the month ring turns with a swipe. Light and dark open like a circle from their button. Hiding amounts, the tax sheet and the settings answer faster
- Pages fade into each other in browsers that support it. "Reduce motion" still switches all of this off

### Ready for its own address
- `npm run site -- example.de` makes a folder ready to upload: the website at `/`, the app at `/app/`, only the files visitors need. With the server's security rules, a page for wrong addresses, the files for search engines, the right QR code and link previews. Steps and costs: docs/HOSTING.md
- As long as the legal notice has empty fields, that website tells search engines to stay away
- The app, the server functions and the regular check accept a new address through a setting, without new code

### Website on small screens
- A menu with all sections; before, the links were missing below 1120 px. Presentation mode shows how far the talk is
- Says what a midijob is, and names it next to the minijob, so the word isn't taken for a typing mistake

### Privacy in both chats
- Personal details are taken out on the device before a question can reach the AI, and again on the server. The exact text is shown first and can be refused
- Consent can be withdrawn and the chat cleared at any time
- Messages that suggest distress are never sent; the chat names people to talk to

### Project website
- `about/`: what Verdiento does, in German and English. Floating paydays open the page, and the real app runs live beside its three steps while you scroll. Visitors can fill in a month, change the pay, see how many people have a second job, compare the planned ways to earn money, and see what leaves the device. Motion can be paused. "Present" shows it as ten full-screen slides, controlled with a clicker, arrow keys or swipes

- Invoices for self-employed work: unbilled shifts become a German invoice (PDF), with the due date among the paydays. Sending and online payment through the user's own Mollie account is built but switched off until it is set up (`docs/INVOICES.md`)
- A second version of the website, first with the proposed name "Wannetto", with an overview of the features and common questions. The first version stays as it is; it is also kept as the tag `website-v2-backup`
- Floating chat on the website: answers about the project and the 20 checked rules, works out net pay, and gives a guided tour of the page. Its written answers work without sending anything. App and website share the matching code (`api/v1/answers.js`)
- AI answers in the website's chat for questions without a written answer: after consent, with sources, limits per visitor, day and month, and only the page's own facts about the project. Built but switched off until it is set up (`docs/WEBSITE-CHAT.md`)

### Demo, assistant and 2027 rules
- Demo: `?demo` opens the whole app with made-up data that lives only in the browser tab
- Front page for website visitors: take-home calculator, current figures with sources, what the app does
- Assistant "Ask Verdiento": 20 checked answers with sources and dates, answers from your own shifts on the device, and an optional AI part that searches official websites (off until set up, see docs/ASSISTANT.md)
- 2027 rates (provisional): decided insurance figures, minijob limit and minimum wage; wage tax by the 2026 tables until the tax reform is decided
- Weekly comparison of every rule with its source page

### Own repository
- Verdiento now has its own repository and site (github.com/Uttam-Muthukrishnan/paydial, uttam-muthukrishnan.github.io/paydial). Punchcard stays as it is. On one device the two keep their sign-in, saved data and offline files apart.

### Renamed
- The new app is called Verdiento. Internal names (`PUNCHCARD_CONFIG`, `punchcard.` storage keys) stay, so existing data and settings carry over. Sign-in emails still come from the shared Supabase sender "PunchCard".

### Features
- Paydays panel: each job has its own pay period and payday (e.g. 16th to 15th, paid on the 20th); shows per payday what you have earned and the take-home after tax and insurance, live while clocked in, including finished periods not yet paid
- Main job uses your tax class, other jobs class VI (minijobs stay tax-free), with a warning when minijobs together pass the limit
- Pay schedules sync across devices once section 7 of `supabase.sql` has been run (also in `docs/sql/2026-12-pay-schedules.sql`); until then they stay on the device. Personal tax details never leave the device
- Tax & pay setup for Germany: gross to net and net to gross, job categories (full-time, part-time, minijob, midijob, working student, apprentice), tax classes I to VI with a class finder, all 16 states, church tax, children and health fund rate
- Independent German payroll API (`api/v1/`): a dependency-free calculator and yearly rates files that apps load at runtime, so publishing a new year updates every app
- Automated checks of the calculator against known 2026 results, and a reminder workflow when next year's rates are due

## 1.0.0 (2026-12-11)

First public release, live at https://uttam-muthukrishnan.github.io/paydial/.

### Features
- Month dial of worked days, filling by hours and split by job colour
- Multiple part-time jobs, each with its own hourly pay and colour; archive instead of delete
- Clock in / out synced across devices in real time; discard a mistaken clock-in
- Shift logging with overnight shifts, breaks, per-shift rate, notes, overlap and long-shift warnings
- Monthly totals and per-job breakdown; CSV export with a Job column and total row
- Offline-first outbox: changes save on the device and sync later; refused changes are kept with Try again / Discard
- Installable PWA for iPhone, Android and desktop
- Accounts with 6-digit email codes, password reset by code, open sign-up with an optional invite list
- Security: row-level security, optional TOTP two-step sign-in enforced in the database, optional Face ID / Touch ID app lock, leaked-password check, sign out everywhere, delete account
- Sign out button in the top bar

### Reliability fixes before release
- Ownership trigger split into one function per table (a shared trigger failed on the table without the column)
- Partial settings saves update the existing row instead of creating one with default values
- A missing settings row is rebuilt from the device's copy; setup screen prefills existing jobs
- A device signed in to a deleted account is sent to sign-in instead of the setup screen

### Operations
- GitHub Actions: static checks on every push; uptime check and Supabase keep-alive every 6 hours
- Documentation: architecture with diagrams, setup, user guide, operations and testing
