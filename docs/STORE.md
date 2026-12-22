# Verdiento in the App Store and Google Play

Verdiento is one code base published three ways:

| Where | What people get | Built from |
|---|---|---|
| Website | https://uttam-muthukrishnan.github.io/paydial/ (installable as a web app) | the repository files, as they are |
| Google Play | Android app | `android/` + the website files copied into `www/` |
| App Store | iPhone and iPad app | `ios/` + the website files copied into `www/` |

The same account works everywhere, and shifts sync between the website and the apps.

## Building

You need Node.js 20 or newer. Run `npm install` once.

| Task | Command | Needs |
|---|---|---|
| Copy the website into the apps | `npm run sync` | any computer |
| Open the Android project | `npm run android` | Android Studio (Windows, Mac or Linux) |
| Open the iOS project | `npm run ios` | a Mac with Xcode 16 or newer |
| Redraw icons and splash screens | `npm run assets` | Windows (the artwork script uses PowerShell) |

Run `npm run sync` after every change to the website files, so the apps get the change too.

On Windows, paths longer than 260 characters break the build tools. Keep the project in a short folder such as `C:\dev\paydial`.

### Android release

1. Run `npm run android`, then in Android Studio choose **Build > Generate Signed App Bundle**.
2. Create an upload key the first time, then keep the key file and its passwords safe and private. **Never put them in the repository.** If you lose them, Play's key reset takes days.
3. Upload the `.aab` file to the Play Console.
4. Raise `versionCode` (by one) and `versionName` in `android/app/build.gradle` for every release.

### iOS release

1. On a Mac, run `npm run ios`. That also creates the Swift package links Windows can't make.
2. In Xcode, under **Signing & Capabilities**, choose your Apple developer team.
3. Choose **Product > Archive**, then **Distribute App > App Store Connect**.
4. Raise the version and build number in Xcode for every release.

No Mac? A cloud build service such as Codemagic or Ionic Appflow can build and upload the iOS app from this repository.

## Accounts and one-time setup (owner only)

- **Apple Developer Program:** €99 a year. Enrol as an individual with your Apple ID and ID document.
- **Google Play Console:** $25 once. Identity verification is required.
- **Closed testing on Play:** new personal Play accounts must run a closed test with at least 12 testers for 14 days in a row before the app can go public.
- **EU trader details:** the EU Digital Services Act (DSA) makes both stores ask whether you are a trader. If you are, your address, phone and email are shown on the listing. Use the same details as the Impressum.
- **Supabase:** keep `https://uttam-muthukrishnan.github.io/paydial/` in the Redirect URLs. Email links from the apps open the website on purpose.

## Store listing

**App name:** Verdiento

**Subtitle (App Store, 30 characters max)**
- EN: Shifts, pay and paydays
- DE: Schichten, Lohn und Zahltage

**Short description (Play, 80 characters max)**
- EN: Log shifts, see your take-home pay after German tax, and know when payday comes.
- DE: Schichten erfassen, Nettolohn nach deutschen Abzügen sehen, Zahltag im Blick.

**Full description, English**

> Verdiento is for anyone paid by the hour: part-time jobs, Minijobs, working students and apprentices.
>
> • Clock in and out with one tap, or add shifts afterwards. Breaks and overnight shifts are handled.
> • See every shift on a monthly dial, with hours and pay for the month.
> • Several jobs, each with its own hourly rate, pay period and payday.
> • See how the month adds up, day by day, compared with the last one.
> • Ask about breaks, holiday, sick pay or taxes and get checked answers with their official source. These answers are made on your device.
> • Take-home pay after German wage tax, solidarity surcharge, church tax and social insurance, using the official BMF formulas for the year.
> • Not sure of your tax class? Answer a few questions and Verdiento suggests it.
> • A reminder on payday, and one if you forget to clock out.
> • Works offline. Changes sync when you're back online, across your phone, tablet and computer.
> • Your data stays yours: no ads, no trackers, no analytics. Export to CSV, or delete your account in the app at any time.
>
> In German and English.
>
> Verdiento gives estimates. Your payslip is what counts.

**Full description, German**

> Verdiento ist für alle, die nach Stunden bezahlt werden: Teilzeit, Minijob, Werkstudium und Ausbildung.
>
> • Mit einem Tipp ein- und ausstempeln oder Schichten nachtragen. Pausen und Nachtschichten werden berücksichtigt.
> • Alle Schichten auf einer Monatsübersicht, mit Stunden und Lohn.
> • Mehrere Jobs, jeder mit eigenem Stundenlohn, Abrechnungszeitraum und Zahltag.
> • Sehen, wie der Monat Tag für Tag wächst, im Vergleich zum letzten.
> • Fragen zu Pausen, Urlaub, Krankheit oder Steuern stellen und geprüfte Antworten mit amtlicher Quelle erhalten. Diese Antworten entstehen auf Ihrem Gerät.
> • Nettolohn nach Lohnsteuer, Solidaritätszuschlag, Kirchensteuer und Sozialversicherung, nach den amtlichen BMF-Formeln des Jahres.
> • Steuerklasse unklar? Ein paar Fragen beantworten, und Verdiento schlägt sie vor.
> • Erinnerung am Zahltag und wenn Sie das Ausstempeln vergessen.
> • Funktioniert offline. Änderungen werden synchronisiert, sobald Sie wieder online sind, auf Telefon, Tablet und Computer.
> • Ihre Daten gehören Ihnen: keine Werbung, kein Tracking, keine Analyse. CSV-Export und Kontolöschung jederzeit in der App.
>
> Auf Deutsch und Englisch.
>
> Verdiento liefert Schätzungen. Maßgeblich ist Ihre Lohnabrechnung.

**Category:** Finance (both stores)

**Keywords (App Store, 100 characters max)**
- EN: shift,hours,timesheet,minijob,payday,net pay,wage,tax class,part-time,working student
- DE: Schicht,Stunden,Arbeitszeit,Minijob,Zahltag,Netto,Lohn,Steuerklasse,Teilzeit,Werkstudent

**Age rating:** 4+ (App Store), "Everyone" (IARC questionnaire on Play). There's no user-to-user contact, no purchases and no ads.

**Links**
- Privacy policy: https://uttam-muthukrishnan.github.io/paydial/legal.html#datenschutz
- Support and marketing: https://uttam-muthukrishnan.github.io/paydial/legal.html#impressum
- Account deletion (Play asks for a web link): https://uttam-muthukrishnan.github.io/paydial/. Sign in, then go to Settings > Delete my account. The privacy policy also says how to ask for deletion by email.

## Privacy answers

Both stores ask what data the app collects. The answers match `legal.html`. Change both if the app changes.

| Data | Collected? | Linked to the user? | Purpose | Notes |
|---|---|---|---|---|
| Email address | Yes | Yes | App functionality (account) | Required to sign in |
| Other user content: shifts, jobs, rates, pay schedule | Yes | Yes | App functionality | Synced to your account |
| Tax answers (tax class, church tax, children, health insurer) | **No** | — | — | Kept only on the device, never sent |
| Location, contacts, photos, health, financial account numbers | No | — | — | — |
| Analytics, crash logs, advertising ID | No | — | — | No third-party SDKs |
| Tracking across apps or websites | No | — | — | |

- **Play Data safety:** data is encrypted in transit (HTTPS) and users can request deletion (in the app).
- **App Store:** set "Data used to track you" to None.

## Notes for app review

> Verdiento tracks hourly-paid shifts and estimates German take-home pay. Sign in with the review account below (it contains sample shifts in two jobs). All features are free; there are no purchases. Notifications are optional and only used for payday and "still clocked in" reminders, scheduled on the device. The account can be deleted in Settings > Delete my account.

Create a separate review account with sample shifts on the live project before submitting. Enter its email and password only in the store consoles' review-access fields, never in this file.

## Screenshots

Ready to upload in `resources/store/en` and `resources/store/de`, made from the demo with made-up data:

| Files | For | Size |
|---|---|---|
| `app-store-1` to `-5` | App Store, 6.9" iPhone | 1320 × 2868 |
| `ipad-1` to `-3` | App Store, 13" iPad | 2064 × 2752 |
| `google-play-1` to `-5` | Google Play, phone | 1080 × 1920 |
| `google-play-banner` | Google Play, feature graphic | 1024 × 500 |

They show, in this order: next payday and running shift, the month, the paydays, gross to net, a checked answer.
After a change to the look of the app: `node scripts/store-pictures.mjs`.

## iPhone privacy manifest

The Filesystem plugin (used to share exports) reads file dates, and Apple wants that declared. The file is ready:
`ios/App/App/PrivacyInfo.xcprivacy`. In Xcode, right-click the App folder, choose "Add Files to App…", pick it and
tick the App target. Run `npm run sync` on the Mac first, so the Share, Filesystem and Haptics plugins are linked.

| Store | Required sizes |
|---|---|
| App Store | 6.9" iPhone (1320 × 2868) and 13" iPad (2064 × 2752) if iPad is supported |
| Google Play | at least 2 phone screenshots, 1080 × 1920 or larger, plus a 1024 × 500 feature graphic |

## Before each release

- [ ] `npm test` passes and CI is green
- [ ] Tax rates for the coming year are published and checked against the BMF Prüftabellen
- [ ] `npm run sync`, then a test on a real Android phone and a real iPhone: sign in, clock in and out, offline, a reminder, and Delete my account on a test account
- [ ] Version numbers raised
- [ ] `legal.html` is complete (no `[brackets]`) and matches the privacy answers above
