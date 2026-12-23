# User guide

Everything you can do in Verdiento, in the order you'll need it.

**Open the app:** https://uttam-muthukrishnan.github.io/paydial/

## Getting started

1. Tap **Create an account**. Enter your email and a password (8+ characters, letters and numbers). Passwords that have appeared in known data leaks are refused.
2. Check your email for **"Your Verdiento code is ready to clock in"**. Look in spam the first time and mark it *Not spam*. Type the 6-digit code into the app.
3. Add your **name**, your **currency**, and **every part-time job** you work, each with its hourly pay. Tap **+ Add another job** for more. Tap **Start tracking**.

## Install it like an app

| Device | How |
|---|---|
| iPhone / iPad | Open the link in **Safari** → **Share** → **Add to Home Screen** → **Add** |
| Android | Open in **Chrome** → **⋮** → **Install app** |
| Laptop | Chrome or Edge: the install icon in the address bar. Or just bookmark it. |

Sign in once and it stays signed in. It opens even without signal. Step-by-step help for each phone, and fixes if something doesn't appear: [INSTALL.md](INSTALL.md).

## The screen

- **The dial.** One segment per day, read clockwise from the top. A worked day fills from the inside out (10+ hours fills it). A day with two jobs fills in both colours. Today is outlined and the needle points at it.
  - **Tap an empty day** to log a shift on it.
  - **Tap a worked day** to see its shifts or add another (a small dot marks split shifts).
  - **Change month** with ‹ ›, **Today**, swiping the dial, or the ← → keys.
- **Clock panel.** Shows whether you're on shift. With several jobs, tap the one you're starting, then **Clock in**.
- **Totals.** Earned this month, hours, shifts, days worked, days off, then hours and pay for each job.
- **Shift list.** Every shift that month. Tap one to edit or delete it.
- **Top bar.** The square light is the sync status: yellow means saved, red means offline with changes waiting. **Settings** and **Sign out** are next to it.

## Logging work

### Clock in and out
1. Choose the job, then tap **Clock in**. The timer appears on every device you're signed in on.
2. When you finish, tap **Clock out**. Check the times, add an unpaid break, and tap **Clock out** to save.
3. Clocked in by mistake? Tap **Clock out**, then **Discard**.

### Add a shift afterwards
Tap **Log a shift** (or a day on the dial). Pick the job; its pay fills in. Set the date, start, end and break. For a one-off different rate (holiday pay) just change the rate on that shift. Add a note if you like.

- **Overnight:** an end time earlier than the start (22:00 to 04:00) counts as ending the next day.
- **Warnings:** you're told if a shift overlaps another that day, is over 14 hours, or if you've been clocked in a very long time.

### Edit or delete
Tap the shift in the list, or the day on the dial and then the shift. Change anything and **Save shift**, or **Delete**.

## Jobs and settings

**Settings → Your jobs:** rename a job, change its pay, add jobs, or remove them with ×.

- Changing a job's pay affects **new** shifts only. Past shifts keep the rate they were logged with.
- Removing a job that has shifts **keeps those shifts**, tagged *(removed)*. A job with no shifts is deleted.

Also in Settings: your name and currency, **Export this month (CSV)**, password change, and the security options below.

## Paydays, tax and net pay (Germany)

Every job can pay on its own schedule, so the **Paydays** panel shows, for each job:

- **When** you're paid next, and how many days away it is.
- **Which period** the money is for (for example 16 Nov – 15 Dec), and whether that period is finished or still running.
- **How much:** the take-home pay after tax and insurance, and the gross it comes from.

It updates live: while you're clocked in, the running shift is added every few seconds. A finished period stays in the list until its payday, so on 3 January you still see December's pay that arrives on the 15th.

Tap **Tax & pay setup** to:

- **About you:** your tax class (with a short questionnaire if you're not sure), state, age, children, church tax and your health fund's extra rate. Turn off **Work out German tax and insurance** if you're not paid in Germany; you'll then see gross pay only.
- **Your jobs:** for each job, the kind of job (full-time, part-time, minijob, working student or apprentice), its **pay period** (for example "1st to last day of the month" or "16th to 15th") and the day it **pays** (for example the 15th, or the last day of the month). With two or more jobs, pick your **main job**: it uses your tax class, and the others are taxed in class VI, except minijobs. A payday on a weekend is shown on the Friday before, as most employers pay early.
- **Try an amount:** any gross pay to net, or the net you want to the gross you'd need.

Pay schedules (pay period, payday, kind of job, main job) are saved with your jobs, so every device shows the same paydays. Your personal tax details (tax class, state, age, children, church tax) stay on this device only and are removed when you sign out. The figures are estimates for planning, using the official rules for the year each period belongs to, which the app downloads so they stay up to date.

## Money: what's left, statements and payslips

- **What's left.** The **Money** panel shows what remains until the end of the month: pay that has arrived, pay still to come (after tax), minus what you've spent and the regular payments still ahead. While you're clocked in it rises live.
- **Add spending.** Type an amount and what it was for. The category is chosen for you; tap the entry to change it, and Verdiento remembers it for next time.
- **Account balance.** Enter your balance once. From then on Verdiento counts along: every payment, every pay, every regular payment. Reading a bank statement makes it exact again.
- **Automatic payments.** On an iPhone, the Shortcuts app can pass on each payment, so you see at once what you spent and what's left. **Automatic payments** shows the steps ([PAYMENTS.md](PAYMENTS.md)).
- **Refunds.** Money back from a shop is matched to your purchase and lowers what you spent there.
- **Read a bank statement.** At your bank, export your bookings as CSV, CAMT or MT940, then open the file here. Verdiento shows what it found before anything is saved. Reading the same file again changes nothing.
- **Regular payments and budget.** Rent, phone and passes are taken off in advance. They can also come every three, six or twelve months. With a budget, you hear about it at 80% and when it's used up; single categories can have their own limit.
- **Check a payslip.** Upload the PDF, or type in the numbers. Compare what was read with your payslip, tap **Check**, and you get a report: hours and gross against your shifts, every deduction against Verdiento's calculation, why they differ and what each line means. If the payslip lists them, the report also shows what the gross is made of (hours, overtime, holiday, bonuses) and what's on your time account. If you type the numbers in, fill in **Taxable gross** when it's smaller than the gross, and **Pay for them** when the gross also contains holiday, bonuses or a time account.
- **Full contributions in a short month.** If your regular pay is above €2,000 a month (all jobs together), tick that for the job under **Tax & pay setup**. Otherwise Verdiento uses the reduced midijob contributions for a month between €603.01 and €2,000.
- **Month's report.** Income, taxes and insurance, spending by category, regular payments and checked payslips on one page, to print or save as a PDF.
- **Notices.** The bell shows pay that arrived or is missing, payments due and your budget. In the browser, device notifications appear only while Verdiento is open.
- **Protection.** All of this stays on this device, encrypted. It isn't on your other devices: save a **backup** (one encrypted file) and restore it there. You can add your own password, and then open with a fingerprint or face. If you forget the password, the data can't be recovered.

## Planning

- **The next 60 days.** Your balance day by day, with pay, regular payments and your usual spending. The tightest day is marked. Move over the line, or use the arrow keys, to read any day.
- **Contracts.** What each one costs a month, a year and in hours of work, and until when you can cancel. **Write the cancellation** makes the letter; you send it yourself.
- **Savings goals.** How much you need a month. What you put aside no longer counts as available.
- **Shared bills.** One pays, everyone shares. Verdiento works out who gives how much to whom and shows a QR code that German banking apps can read, with account, amount and purpose filled in.
- **Tax return.** What the tax office may pay back for the year, how that comes about, whether and by when you must file, and where to enter what. Add pay from other jobs, your way to work and study costs. An estimate, not tax advice.
- **All accounts.** Savings, cash, investments and debts in one total.
- **Calculators.** Can I afford this? How much do I need to work for a net amount? Loans, savings, VAT.
- **Security check.** What's protected and what you can still turn on.

## Security options

| Option | What it does |
|---|---|
| **Two-step sign-in** | Signing in on a new device also needs a 6-digit code from an authenticator app (iPhone Passwords, Google Authenticator, Microsoft Authenticator, 1Password). |
| **App lock** | On this device, asks for Face ID, Touch ID or the passcode when you open the app return after a minute away, or haven't touched it for five minutes. The app is blurred in the app switcher. |
| **Sign out other devices / everywhere** | Ends your sessions elsewhere, e.g. after losing a phone. That device's saved copy is deleted when it next connects. |
| **Delete my account** | Permanently removes your account and every shift. Export a CSV first if you want a copy. |

Changing the password, turning two-step on or off, and deleting the account all ask for your current password first (and the authenticator code if two-step is on).

## Offline and syncing

You can log shifts and clock in with no signal. Changes are saved on the device and upload automatically when you're back online; the light turns yellow again when everything is saved.

If the server ever refuses a change, a red bar appears: **Try again** sends it again, **Discard** drops it. Nothing is thrown away silently.

## Troubleshooting

| Problem | Fix |
|---|---|
| No code email | Check spam. Wait a minute and tap **Send a new code**. Use the newest email. |
| "That code is wrong or has expired" | Codes last 10 minutes. Request a new one. |
| Stuck on the setup page | Fill in name, currency and jobs and tap **Start tracking**. Wrong account? Tap **Not you? Sign out**. |
| "That account no longer exists" | The account was deleted. Create a new one. |
| Lost your authenticator app | Ask the person who runs this Verdiento to remove your two-step factor in Supabase (**Authentication → Users**). |
| Installed app shows an old version | Close it fully and reopen it. On a laptop press **Ctrl + Shift + R**. |
