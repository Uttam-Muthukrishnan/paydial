/* Paydial — © 2026 Uttam Muthukrishnan. All rights reserved.
   Languages: German (Deutsch) and English.
   The English text in index.html and app.js is the key; this file holds the German. A watcher translates
   every text the app shows (and its labels for screen readers) the moment it appears, so new screens
   are covered without touching their code. User content (job names, notes) is marked translate="no".
   The choice is kept on the device; by default it follows the device language. */
(function () {
  "use strict";
  const KEY = "paydial.lang";
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* private mode */ }
  const device = (navigator.languages && navigator.languages[0]) || navigator.language || "en";
  const lang = saved === "de" || saved === "en" ? saved : /^de\b/i.test(device) ? "de" : "en";
  const locale = lang === "de" ? "de-DE" : "en-GB";
  document.documentElement.lang = lang;

  const api = {
    lang, locale,
    set(l) { try { localStorage.setItem(KEY, l); } catch { /* ignore */ } location.reload(); },
    t: (s) => s,
  };
  window.PaydialI18n = api;

  // The DE / EN switch in the footers.
  const markSwitch = () => document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  markSwitch();
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-lang]");
    if (b && b.dataset.lang !== lang) api.set(b.dataset.lang);
  });
  if (lang !== "de") return;

  /* ---------- exact texts ---------- */
  const DE = {
    // Sign-in and onboarding
    "Shifts · pay · paydays": "Schichten · Lohn · Zahltage",
    "Paydial couldn't load. Check your internet connection, then try again.": "Paydial konnte nicht geladen werden. Prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.",
    "Try again": "Erneut versuchen",
    "Enter your email and we'll send you a code to set a new password.": "Geben Sie Ihre E-Mail-Adresse ein. Wir senden Ihnen einen Code, mit dem Sie ein neues Passwort festlegen.",
    "Email": "E-Mail",
    "Send code": "Code senden",
    "Back to sign in": "Zurück zur Anmeldung",
    "Enter the code we emailed you.": "Geben Sie den Code aus unserer E-Mail ein.",
    "Code": "Code",
    "New password": "Neues Passwort",
    "8+ characters, letters and numbers": "mind. 8 Zeichen, Buchstaben und Ziffern",
    "Type it again": "Wiederholen",
    "Confirm": "Bestätigen",
    "Send a new code": "Neuen Code senden",
    "Use a different email": "Andere E-Mail-Adresse verwenden",
    "Two-step sign-in is on. Open your authenticator app and enter the 6-digit code for Paydial.": "Die Zwei-Faktor-Anmeldung ist aktiv. Öffnen Sie Ihre Authenticator-App und geben Sie den 6-stelligen Code für Paydial ein.",
    "Authenticator code": "Authenticator-Code",
    "Verify": "Prüfen",
    "Lost your authenticator? Sign out": "Authenticator verloren? Abmelden",
    "Choose a new password.": "Wählen Sie ein neues Passwort.",
    "Save new password": "Neues Passwort speichern",
    "Sign in to see your shifts on any device.": "Melden Sie sich an, um Ihre Schichten auf jedem Gerät zu sehen.",
    "Password": "Passwort",
    "Sign in": "Anmelden",
    "Forgot password?": "Passwort vergessen?",
    "Create an account": "Konto erstellen",
    "Create your free account. We'll email you a code to confirm it's you.": "Erstellen Sie Ihr kostenloses Konto. Wir senden Ihnen einen Code per E-Mail, um Ihre Adresse zu bestätigen.",
    "Create account": "Konto erstellen",
    "Already have an account? Sign in": "Sie haben schon ein Konto? Anmelden",
    "Last step: where do you work? Add every part-time job you have, each with its own hourly pay.": "Letzter Schritt: Wo arbeiten Sie? Tragen Sie jeden Job mit seinem Stundenlohn ein.",
    "Your name": "Ihr Name",
    "optional": "optional",
    "Currency": "Währung",
    "+ Add another job": "+ Weiteren Job hinzufügen",
    "Start tracking": "Los geht's",
    "Not you? Sign out": "Nicht Sie? Abmelden",
    "Paydial now tracks more than one job. Add each part-time job you work, like a warehouse and a restaurant. Your existing shifts go under the first job, and you can move any of them later.": "Paydial erfasst jetzt mehrere Jobs. Tragen Sie jeden Job ein, zum Beispiel Lager und Restaurant. Ihre bisherigen Schichten kommen zum ersten Job; Sie können sie später verschieben.",
    "Save my jobs": "Jobs speichern",
    "e.g. Shop": "z. B. Laden",
    "e.g. Café": "z. B. Café",
    "Per hour": "pro Stunde",
    "Job name": "Name des Jobs",
    "Hourly pay": "Stundenlohn",
    "Remove this job": "Diesen Job entfernen",
    "Show": "Zeigen",
    "Hide": "Verbergen",
    "Show password": "Passwort zeigen",
    "Hide password": "Passwort verbergen",
    "Weak": "Schwach",
    "Okay": "Mittel",
    "Strong": "Stark",
    "Very strong": "Sehr stark",

    // App shell
    "Sync status": "Synchronisierung",
    "Synced": "Synchronisiert",
    "Offline": "Offline",
    "Settings": "Einstellungen",
    "Sign out": "Abmelden",
    "Discard": "Verwerfen",
    "Add Paydial to your Home Screen: tap": "Paydial zum Home-Bildschirm hinzufügen: Tippen Sie auf",
    "Share": "Teilen",
    "then": "und dann auf",
    "Add to Home Screen": "Zum Home-Bildschirm",
    "Got it": "Verstanden",
    "Previous month": "Vorheriger Monat",
    "Next month": "Nächster Monat",
    "Today": "Heute",
    "Tomorrow": "Morgen",
    "Days of the month": "Tage des Monats",
    "This month": "Dieser Monat",
    "hours": "Stunden",
    "hours worked": "Stunden gearbeitet",
    "Tap a day to log a shift. Filled days are days you worked: the fuller, the longer.": "Tippen Sie auf einen Tag, um eine Schicht einzutragen. Gefüllte Tage sind Arbeitstage: je voller, desto länger.",
    "Next payday": "Nächster Zahltag",
    "Show my take-home pay": "Meinen Nettolohn anzeigen",
    "You're off the clock.": "Sie sind ausgestempelt.",
    "Job to clock in to": "Job zum Einstempeln",
    "Clock in": "Einstempeln",
    "Clock out": "Ausstempeln",
    "On shift": "Im Dienst",
    "Month totals": "Monatssummen",
    "Earned this month, before tax": "Diesen Monat verdient, brutto",
    "Hours": "Stunden",
    "Shifts": "Schichten",
    "Days worked": "Arbeitstage",
    "Days off": "Freie Tage",
    "Upcoming paydays": "Kommende Zahltage",
    "Paydays": "Zahltage",
    "Tax & pay setup": "Steuer & Lohn einrichten",
    "Nothing to be paid yet. Log a shift or clock in, and what you've earned shows here by payday.": "Noch nichts auszuzahlen. Tragen Sie eine Schicht ein oder stempeln Sie ein; Ihr Verdienst erscheint hier nach Zahltag.",
    "Shifts in": "Schichten im",
    "Log a shift": "Schicht eintragen",
    "No shifts this month yet. Clock in when you start, or tap a day on the dial to add one.": "Diesen Monat noch keine Schichten. Stempeln Sie zu Beginn ein oder tippen Sie auf einen Tag, um eine hinzuzufügen.",
    "Log your first shift and Paydial shows here what reaches your bank account, and when.": "Tragen Sie Ihre erste Schicht ein. Paydial zeigt hier, was auf Ihrem Konto ankommt und wann.",
    "no job": "kein Job",
    "No job": "Kein Job",
    "Off": "Aus",
    "tap to log": "tippen zum Eintragen",

    // Shift dialog
    "Job": "Job",
    "Date": "Datum",
    "Start": "Beginn",
    "End": "Ende",
    "Unpaid break (min)": "Unbezahlte Pause (Min.)",
    "Rate": "Stundenlohn",
    "Note": "Notiz",
    "e.g. closing shift": "z. B. Spätschicht",
    "Delete": "Löschen",
    "Cancel": "Abbrechen",
    "Save shift": "Schicht speichern",
    "Edit shift": "Schicht bearbeiten",
    "Day": "Tag",
    "Close": "Schließen",
    "Add another shift": "Weitere Schicht",
    "Add a start and end time.": "Tragen Sie Beginn und Ende ein.",
    "(ends next day)": "(endet am nächsten Tag)",
    "The break is as long as the whole shift.": "Die Pause ist so lang wie die ganze Schicht.",
    "Add a date, start time and end time.": "Tragen Sie Datum, Beginn und Ende ein.",
    "Pick a date between the years 2000 and 2100.": "Wählen Sie ein Datum zwischen 2000 und 2100.",
    "Less than a minute on the clock, so there's nothing to save. Set the real times, or tap Discard.": "Weniger als eine Minute eingestempelt, daher gibt es nichts zu speichern. Tragen Sie die richtigen Zeiten ein oder tippen Sie auf „Verwerfen“.",
    "This shift has no paid time. Check the start, end and break.": "Diese Schicht hat keine bezahlte Zeit. Prüfen Sie Beginn, Ende und Pause.",
    "Discard this clock-in? No shift will be saved.": "Dieses Einstempeln verwerfen? Es wird keine Schicht gespeichert.",
    "Clock-in discarded.": "Einstempeln verworfen.",
    "Delete this shift? This can't be undone.": "Diese Schicht löschen? Das kann nicht rückgängig gemacht werden.",
    "Shift deleted.": "Schicht gelöscht.",

    // Tax & pay setup
    "Loading this year's rates…": "Die Werte für dieses Jahr werden geladen …",
    "About you": "Über Sie",
    "Show my take-home pay after German tax and insurance": "Meinen Nettolohn nach deutschen Steuern und Sozialabgaben zeigen",
    "A few questions about your life. Paydial works out your tax class and the rest for you. Nothing here leaves this device.": "Ein paar Fragen zu Ihrer Lebenssituation. Paydial ermittelt daraus Ihre Steuerklasse und alles Weitere. Diese Angaben verlassen Ihr Gerät nicht.",
    "Are you married or in a registered civil partnership?": "Sind Sie verheiratet oder in einer eingetragenen Lebenspartnerschaft?",
    "No": "Nein",
    "Yes": "Ja",
    "Does your spouse or partner also earn money?": "Hat Ihr Ehepartner oder Ihre Ehepartnerin ebenfalls ein Einkommen?",
    "Who earns more?": "Wer verdient mehr?",
    "Me, clearly": "Ich, deutlich",
    "About the same": "Etwa gleich viel",
    "My partner, clearly": "Mein Partner, deutlich",
    "Does a child live with you whom you raise on your own?": "Lebt ein Kind bei Ihnen, das Sie allein erziehen?",
    "My payslip shows a different tax class": "Auf meiner Lohnabrechnung steht eine andere Steuerklasse",
    "Tax class on my payslip": "Steuerklasse laut Lohnabrechnung",
    "Use the suggestion": "Vorschlag verwenden",
    "Your payslip (Lohnabrechnung) shows it as \"StKl\" or \"Steuerklasse\". The class your employer uses is the one that counts.": "Auf der Lohnabrechnung steht sie als „StKl“ oder „Steuerklasse“. Maßgeblich ist die Klasse, die Ihr Arbeitgeber verwendet.",
    "Your age": "Ihr Alter",
    "Where you live": "Ihr Bundesland",
    "Children": "Kinder",
    "Of them under 25": "Davon unter 25",
    "All": "Alle",
    "Are you a member of a church that collects church tax?": "Sind Sie Mitglied einer Kirche, die Kirchensteuer erhebt?",
    "For example the Catholic or Protestant church, or a Jewish community. If you've left the church officially, choose No.": "Zum Beispiel katholische oder evangelische Kirche oder eine jüdische Gemeinde. Wenn Sie offiziell ausgetreten sind, wählen Sie „Nein“.",
    "Your health insurer's extra rate (%)": "Zusatzbeitrag Ihrer Krankenkasse (%)",
    "Zusatzbeitrag": "Zusatzbeitrag",
    "Every public health insurer (Krankenkasse) sets its own extra rate. It's in their letter or on their website. Leave the average if you're not sure; it changes take-home pay by only a few euros.": "Jede gesetzliche Krankenkasse legt ihren eigenen Zusatzbeitrag fest. Er steht im Schreiben oder auf der Website Ihrer Kasse. Lassen Sie im Zweifel den Durchschnitt stehen; der Unterschied beträgt nur wenige Euro.",
    "Your jobs": "Ihre Jobs",
    "Each job has its own pay period and payday. Look at your contract or payslip (\"Abrechnungszeitraum\"); if unsure, most employers pay for the calendar month at the end of the month.": "Jeder Job hat seinen eigenen Abrechnungszeitraum und Zahltag. Sehen Sie in Ihren Vertrag oder Ihre Lohnabrechnung („Abrechnungszeitraum“). Im Zweifel: Die meisten Arbeitgeber zahlen den Kalendermonat zum Monatsende.",
    "Quick calculator": "Schnellrechner",
    "Try any monthly pay, for example to compare a job offer.": "Probieren Sie ein beliebiges Monatsgehalt aus, zum Beispiel um ein Jobangebot zu vergleichen.",
    "Kind of job": "Art der Beschäftigung",
    "Employee (full- or part-time)": "Angestellt (Voll- oder Teilzeit)",
    "Minijob": "Minijob",
    "Working student": "Werkstudent/in",
    "Working student (enrolled, Werkstudent)": "Werkstudent/in (eingeschrieben)",
    "Apprentice (Azubi)": "Auszubildende/r (Azubi)",
    "Work it out from": "Berechnen aus",
    "Gross pay (brutto)": "Bruttolohn",
    "Net pay I want (netto)": "Gewünschtem Nettolohn",
    "Gross a month (€)": "Brutto pro Monat (€)",
    "Net wanted a month (€)": "Gewünschtes Netto pro Monat (€)",
    "It's a second job (class VI)": "Es ist ein Zweitjob (Klasse VI)",
    "Net a month": "Netto pro Monat",
    "Gross needed a month": "Nötiges Brutto pro Monat",
    "Done": "Fertig",
    "Pay period": "Abrechnungszeitraum",
    "Paid on": "Auszahlung am",
    "My main job": "Mein Hauptjob",
    "1st to end of month": "1. bis Monatsende",
    "Last day of the month": "Letzter Tag des Monats",
    "Most jobs. Up to 603 € a month it's treated as a minijob automatically; from 603 to 2,000 € you pay reduced insurance (midijob).": "Die meisten Jobs. Bis 603 € im Monat gilt er automatisch als Minijob; von 603 bis 2.000 € zahlen Sie ermäßigte Sozialabgaben (Midijob).",
    "Your contract says minijob (up to 603 € a month). No wage tax for you; you pay a small pension contribution unless you opted out.": "Ihr Vertrag nennt einen Minijob (bis 603 € im Monat). Für Sie keine Lohnsteuer; Sie zahlen einen kleinen Rentenbeitrag, außer Sie haben sich befreien lassen.",
    "You're enrolled at a university and work up to 20 hours a week in term time. You only pay pension insurance through the job.": "Sie sind an einer Hochschule eingeschrieben und arbeiten im Semester bis zu 20 Stunden pro Woche. Über den Job zahlen Sie nur Rentenversicherung.",
    "Vocational training (Ausbildung). Up to 325 € a month your employer pays all the insurance.": "Berufsausbildung. Bis 325 € im Monat zahlt Ihr Arbeitgeber alle Sozialabgaben.",
    "Gross pay": "Bruttolohn",
    "Solidarity surcharge": "Solidaritätszuschlag",
    "Pension insurance": "Rentenversicherung",
    "Unemployment insurance": "Arbeitslosenversicherung",
    "Health insurance": "Krankenversicherung",
    "Long-term care insurance": "Pflegeversicherung",
    "Net pay (netto)": "Nettolohn",
    "Your employer also pays": "Ihr Arbeitgeber zahlt zusätzlich",
    "Minijob rules": "Minijob-Regeln",
    "Second job, class VI": "Zweitjob, Klasse VI",
    "gross (rates not loaded)": "brutto (Werte nicht geladen)",
    "Gross pay. Turn on German tax and insurance in Tax & pay setup to see take-home pay.": "Bruttolohn. Schalten Sie unter „Steuer & Lohn einrichten“ die deutsche Berechnung ein, um Ihren Nettolohn zu sehen.",
    "Take-home estimates after tax and insurance.": "Geschätzter Nettolohn nach Steuern und Sozialabgaben.",
    "Updating live while you're on shift.": "Wird während Ihrer Schicht laufend aktualisiert.",
    "The tax calculator didn't load. Reload the page and try again.": "Der Steuerrechner wurde nicht geladen. Laden Sie die Seite neu und versuchen Sie es erneut.",
    "Enter a monthly amount up to 100,000 €.": "Geben Sie einen Monatsbetrag bis 100.000 € ein.",
    "Couldn't load the tax rates. Check your connection and try again.": "Die Steuerwerte konnten nicht geladen werden. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
    "You're offline and the tax rates haven't been saved on this device yet. Connect once and try again.": "Sie sind offline und die Steuerwerte sind auf diesem Gerät noch nicht gespeichert. Verbinden Sie sich einmal und versuchen Sie es erneut.",

    // Notes from the calculator (api/v1/de-payroll.js)
    "Working students (Werkstudent, up to 20 hours a week in term time) only pay pension insurance through the job. Health insurance is paid separately (student rate).": "Werkstudierende (bis 20 Stunden pro Woche im Semester) zahlen über den Job nur Rentenversicherung. Die Krankenversicherung läuft separat (Studierendentarif).",
    "Above this pay you may choose private health insurance; this estimate assumes statutory insurance.": "Ab diesem Verdienst können Sie sich privat krankenversichern; diese Schätzung geht von gesetzlicher Versicherung aus.",
    "Tax class VI applies to a second job, so no tax-free allowance is used here.": "Für einen Zweitjob gilt Steuerklasse VI, daher wird hier kein Grundfreibetrag berücksichtigt.",
    "Tax class II needs a child who lives with you. Add your children, or use class I.": "Steuerklasse II setzt ein Kind in Ihrem Haushalt voraus. Tragen Sie Ihre Kinder ein oder verwenden Sie Klasse I.",
    "A second job at the same time is taxed in class VI. Your main job keeps its own class.": "Ein gleichzeitiger Zweitjob wird in Klasse VI besteuert. Ihr Hauptjob behält seine Klasse.",
    "Married, and only you earn, so you pay the lowest wage tax.": "Verheiratet, und nur Sie verdienen: So zahlen Sie die niedrigste Lohnsteuer.",
    "You earn clearly more (about 60% or more of your combined pay), so this usually leaves you both the most each month.": "Sie verdienen deutlich mehr (etwa 60 % oder mehr des gemeinsamen Einkommens). So bleibt Ihnen beiden monatlich meist am meisten.",
    "Your partner earns clearly more, so they take the lower-tax class.": "Ihr Partner verdient deutlich mehr und erhält daher die günstigere Klasse.",
    "You both earn about the same. (IV with factor spreads the tax even more evenly.)": "Sie verdienen etwa gleich viel. (IV mit Faktor verteilt die Steuer noch gleichmäßiger.)",
    "Single and raising a child who lives with you, so you get the single-parent relief.": "Alleinstehend mit einem Kind in Ihrem Haushalt: Sie erhalten den Entlastungsbetrag für Alleinerziehende.",
    "Single, separated or divorced, with no child living with you that you raise alone.": "Ledig, getrennt lebend oder geschieden, ohne allein erzogenes Kind im Haushalt.",

    // Settings and security
    "Each job has its own hourly pay. Changing a rate only affects new shifts. Removing a job keeps its past shifts.": "Jeder Job hat seinen eigenen Stundenlohn. Eine Änderung gilt nur für neue Schichten. Wenn Sie einen Job entfernen, bleiben seine Schichten erhalten.",
    "Save settings": "Einstellungen speichern",
    "Settings saved.": "Einstellungen gespeichert.",
    "Export": "Export",
    "Your shifts are saved to your account and show up on every device you sign in on.": "Ihre Schichten sind in Ihrem Konto gespeichert und erscheinen auf jedem Gerät, auf dem Sie angemeldet sind.",
    "Export this month (CSV)": "Diesen Monat exportieren (CSV)",
    "Account": "Konto",
    "Changing your password, two-step sign-in or deleting the account needs your current password first.": "Für Passwortänderung, Zwei-Faktor-Anmeldung oder Kontolöschung brauchen Sie zuerst Ihr aktuelles Passwort.",
    "Current password": "Aktuelles Passwort",
    "Change password": "Passwort ändern",
    "Security": "Sicherheit",
    "Two-step sign-in": "Zwei-Faktor-Anmeldung",
    "Checking…": "Wird geprüft …",
    "Turn on": "Einschalten",
    "Turn off": "Ausschalten",
    "App lock": "App-Sperre",
    "Reminders": "Erinnerungen",
    "Hide amounts": "Beträge ausblenden",
    "New sign-in notice.": "Hinweis auf neue Anmeldungen.",
    "If your account signs in on another device, Paydial tells you the next time you open it.": "Meldet sich Ihr Konto auf einem anderen Gerät an, sagt Paydial es Ihnen beim nächsten Öffnen.",
    "(the eye at the top) blurs every amount, for checking your pay with people around.": "(das Auge oben) macht alle Beträge unkenntlich, wenn andere mitlesen könnten.",
    "Show amounts": "Beträge anzeigen",
    "Amounts hidden on this device.": "Beträge sind auf diesem Gerät ausgeblendet.",
    "Amounts shown.": "Beträge werden angezeigt.",
    "Overview": "Übersicht",
    "Month": "Monat",
    "Sections": "Bereiche",
    "Quick actions": "Schnellaktionen",
    "Pay by job this month": "Lohn je Job in diesem Monat",
    "Not you? Change your password and use Sign out everywhere in Settings.": "Waren das nicht Sie? Ändern Sie Ihr Passwort und nutzen Sie „Überall abmelden“ in den Einstellungen.",
    "It was me": "Das war ich",
    "Review security": "Sicherheit prüfen",
    "Thanks. We'll tell you about the next new sign-in.": "Danke. Wir informieren Sie bei der nächsten neuen Anmeldung.",
    "Unlock Paydial": "Paydial entsperren",
    "On.": "An.",
    "A reminder on each payday at 9:00, and one if you're still clocked in after 10 hours.": "Eine Erinnerung an jedem Zahltag um 9:00 Uhr und eine, wenn Sie nach 10 Stunden noch eingestempelt sind.",
    "Off. Get a reminder on each payday, and one if you forget to clock out.": "Aus. Erhalten Sie eine Erinnerung an jedem Zahltag und eine, wenn Sie das Ausstempeln vergessen.",
    "Notifications are off for Paydial. Turn them on in your phone's settings, then try again.": "Mitteilungen sind für Paydial ausgeschaltet. Schalten Sie sie in den Einstellungen Ihres Telefons ein und versuchen Sie es erneut.",
    "Sessions": "Sitzungen",
    "Lost a phone or signed in on someone else's computer? Sign out everywhere ends every session, including this one.": "Handy verloren oder an einem fremden Computer angemeldet? „Überall abmelden“ beendet alle Sitzungen, auch diese.",
    "Sign out everywhere": "Überall abmelden",
    "How your data is protected": "So werden Ihre Daten geschützt",
    "Only you can see your shifts.": "Nur Sie sehen Ihre Schichten.",
    "The database checks every request against your login, so no other account can read or change them.": "Die Datenbank prüft jede Anfrage gegen Ihre Anmeldung; kein anderes Konto kann sie lesen oder ändern.",
    "Encrypted in transit.": "Verschlüsselt übertragen.",
    "Everything travels over HTTPS. Your password is never stored, only a one-way hash of it.": "Alles läuft über HTTPS. Ihr Passwort wird nie gespeichert, nur ein nicht umkehrbarer Hashwert.",
    "Confirmed emails only.": "Nur bestätigte E-Mail-Adressen.",
    "New accounts need a code sent to the email address.": "Neue Konten brauchen einen Code, der an die E-Mail-Adresse geschickt wird.",
    "Guessing is blocked.": "Raten wird verhindert.",
    "Wrong passwords and codes are limited on this device and on the server.": "Falsche Passwörter und Codes sind auf dem Gerät und auf dem Server begrenzt.",
    "Leaked passwords are refused.": "Geleakte Passwörter werden abgelehnt.",
    "New passwords are checked against known data leaks. Only the first 5 characters of a scrambled fingerprint of the password are sent, never the password itself.": "Neue Passwörter werden mit bekannten Datenlecks abgeglichen. Dabei werden nur die ersten 5 Zeichen eines verschlüsselten Fingerabdrucks gesendet, nie das Passwort selbst.",
    "(optional) means a stolen password alone isn't enough to get in.": "(optional): Ein gestohlenes Passwort allein reicht dann nicht aus.",
    "(optional) asks for Face ID, Touch ID or your passcode when you come back to the app.": "(optional) fragt nach Face ID, Touch ID oder Ihrem Gerätecode, wenn Sie zur App zurückkehren.",
    "Locked-down page.": "Abgesicherte Seite.",
    "The page only runs its own code and fonts, loads nothing from other companies, and won't open inside another website.": "Die Seite führt nur eigenen Code aus, lädt nichts von anderen Unternehmen und lässt sich nicht in fremde Websites einbetten.",
    "Your data stays yours.": "Ihre Daten gehören Ihnen.",
    "No ads, trackers or analytics. Export it any time, and delete your account and every shift whenever you want.": "Keine Werbung, kein Tracking, keine Analyse. Exportieren Sie jederzeit und löschen Sie Ihr Konto mit allen Schichten, wann Sie wollen.",
    "Deleting your account removes it and all your shifts for good.": "Beim Löschen werden Ihr Konto und alle Schichten endgültig entfernt.",
    "Delete my account": "Mein Konto löschen",
    "Turn on two-step sign-in": "Zwei-Faktor-Anmeldung einschalten",
    "1. In an authenticator app (the iPhone Passwords app, Google Authenticator, Microsoft Authenticator or 1Password), scan this code. On this phone, tap": "1. Scannen Sie diesen Code in einer Authenticator-App (iPhone-App „Passwörter“, Google Authenticator, Microsoft Authenticator oder 1Password). Auf diesem Handy tippen Sie auf",
    "Open in authenticator": "Im Authenticator öffnen",
    "or copy the key instead.": "oder kopieren Sie den Schlüssel.",
    "QR code to add Paydial to your authenticator app": "QR-Code, um Paydial zu Ihrer Authenticator-App hinzuzufügen",
    "Copy key": "Schlüssel kopieren",
    "2. Enter the 6-digit code the app shows for Paydial.": "2. Geben Sie den 6-stelligen Code ein, den die App für Paydial anzeigt.",
    "Paydial is locked": "Paydial ist gesperrt",
    "Unlock with Face ID, Touch ID or your device passcode.": "Entsperren Sie mit Face ID, Touch ID oder Ihrem Gerätecode.",
    "Unlock": "Entsperren",
    "Sign out instead": "Stattdessen abmelden",
    "Off. Turn it on so a stolen or guessed password alone can't get into your account.": "Aus. Schalten Sie sie ein, damit ein gestohlenes oder erratenes Passwort allein nicht genügt.",
    "Off. Ask for Face ID, Touch ID or your passcode when you come back to the app on this device.": "Aus. Fragt auf diesem Gerät nach Face ID, Touch ID oder Gerätecode, wenn Sie zur App zurückkehren.",

    // Messages
    "Open Paydial directly at its own address.": "Öffnen Sie Paydial direkt unter seiner eigenen Adresse.",
    "Preview: changes being tested. The live app is not affected.": "Vorschau: Hier werden Änderungen getestet. Die Live-App ist nicht betroffen.",
    "Enter the 6-digit code from your authenticator app to keep using Paydial.": "Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein, um Paydial weiter zu nutzen.",
    "That authenticator code isn't right. Codes change every 30 seconds: enter the one showing now.": "Dieser Code stimmt nicht. Codes wechseln alle 30 Sekunden: Geben Sie den aktuell angezeigten ein.",
    "That email and password don't match. Check them and try again.": "E-Mail-Adresse und Passwort passen nicht zusammen. Bitte prüfen und erneut versuchen.",
    "Confirm your email first with the code we sent you.": "Bestätigen Sie zuerst Ihre E-Mail-Adresse mit dem zugesandten Code.",
    "New accounts are limited to invited emails at the moment. Contact us (see Legal notice) to be added.": "Neue Konten sind derzeit nur für eingeladene E-Mail-Adressen möglich. Kontaktieren Sie uns (siehe Impressum).",
    "The account couldn't be created. Try again in a minute. If it keeps happening, contact us (see Legal notice).": "Das Konto konnte nicht erstellt werden. Versuchen Sie es in einer Minute erneut. Wenn es weiter passiert, kontaktieren Sie uns (siehe Impressum).",
    "There's already an account with that email. Sign in instead.": "Mit dieser E-Mail-Adresse gibt es bereits ein Konto. Bitte melden Sie sich an.",
    "New accounts are paused at the moment. Please try again later.": "Neue Konten sind momentan pausiert. Bitte versuchen Sie es später erneut.",
    "That code is wrong or has expired. Check the latest email, or send a new code.": "Der Code ist falsch oder abgelaufen. Prüfen Sie die neueste E-Mail oder fordern Sie einen neuen Code an.",
    "Too many tries. Wait a minute, then try again.": "Zu viele Versuche. Warten Sie eine Minute und versuchen Sie es dann erneut.",
    "Choose a password you haven't used here before.": "Wählen Sie ein Passwort, das Sie hier noch nicht verwendet haben.",
    "Choose a stronger password: 8+ characters with letters and numbers, not one used on other sites.": "Wählen Sie ein stärkeres Passwort: mind. 8 Zeichen mit Buchstaben und Ziffern, nicht von anderen Websites.",
    "Can't reach the server. Check your connection and try again.": "Der Server ist nicht erreichbar. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
    "Something went wrong. Try again.": "Etwas ist schiefgelaufen. Bitte erneut versuchen.",
    "Use at least 8 characters for your password.": "Verwenden Sie mindestens 8 Zeichen für Ihr Passwort.",
    "Keep your password to 72 characters or fewer.": "Ihr Passwort darf höchstens 72 Zeichen lang sein.",
    "Use both letters and numbers in your password.": "Verwenden Sie Buchstaben und Ziffern in Ihrem Passwort.",
    "Don't put your email name in your password.": "Verwenden Sie Ihren E-Mail-Namen nicht im Passwort.",
    "That password is too easy to guess. Pick another.": "Dieses Passwort ist zu leicht zu erraten. Wählen Sie ein anderes.",
    "The two passwords don't match.": "Die beiden Passwörter stimmen nicht überein.",
    "Signing in…": "Anmeldung läuft …",
    "Enter the 6-digit code from your authenticator app.": "Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein.",
    "Signed out. If you've lost your authenticator app, contact us (see Legal notice) to turn two-step sign-in off for your account.": "Abgemeldet. Wenn Sie Ihre Authenticator-App verloren haben, kontaktieren Sie uns (siehe Impressum), um die Zwei-Faktor-Anmeldung abzuschalten.",
    "Creating account…": "Konto wird erstellt …",
    "Set new password": "Neues Passwort festlegen",
    "Confirm account": "Konto bestätigen",
    "Too many wrong codes. Tap “Send a new code” and use the code in the newest email.": "Zu viele falsche Codes. Tippen Sie auf „Neuen Code senden“ und verwenden Sie den Code aus der neuesten E-Mail.",
    "Enter the code from the email. It's just numbers.": "Geben Sie den Code aus der E-Mail ein. Er besteht nur aus Ziffern.",
    "Password changed. You're signed in.": "Passwort geändert. Sie sind angemeldet.",
    "Email confirmed. Welcome!": "E-Mail-Adresse bestätigt. Willkommen!",
    "One more step: enter the 6-digit code from your authenticator app.": "Noch ein Schritt: Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein.",
    "New code sent. Use the newest email.": "Neuer Code gesendet. Verwenden Sie die neueste E-Mail.",
    "Password changed.": "Passwort geändert.",
    "That's the most jobs you can add here.": "Mehr Jobs können hier nicht hinzugefügt werden.",
    "Give every job a name, like Warehouse or Restaurant.": "Geben Sie jedem Job einen Namen, zum Beispiel Lager oder Restaurant.",
    "Add at least one job, with its hourly pay.": "Tragen Sie mindestens einen Job mit Stundenlohn ein.",
    "Jobs saved.": "Jobs gespeichert.",
    "That account no longer exists. Sign in, or create a new account.": "Dieses Konto gibt es nicht mehr. Melden Sie sich an oder erstellen Sie ein neues Konto.",
    "Almost done: confirm your name and currency. Your jobs and shifts are safe.": "Fast fertig: Bestätigen Sie Name und Währung. Ihre Jobs und Schichten sind sicher.",
    "Sign out on every device, including this one?": "Auf allen Geräten abmelden, auch auf diesem?",
    "Signed out on every device.": "Auf allen Geräten abgemeldet.",
    "Signed out. Sign in to see your shifts on any device.": "Abgemeldet. Melden Sie sich an, um Ihre Schichten auf jedem Gerät zu sehen.",
    "You're still clocked in. The timer keeps running while you're signed out. Sign out anyway?": "Sie sind noch eingestempelt. Der Timer läuft weiter, während Sie abgemeldet sind. Trotzdem abmelden?",
    "Enter your current password first.": "Geben Sie zuerst Ihr aktuelles Passwort ein.",
    "You need a connection to do this.": "Dafür brauchen Sie eine Internetverbindung.",
    "Enter the 6-digit code from your authenticator app as well.": "Geben Sie außerdem den 6-stelligen Code aus Ihrer Authenticator-App ein.",
    "Your current password isn't right.": "Ihr aktuelles Passwort stimmt nicht.",
    "That authenticator code wasn't right. Enter the code showing now to keep using Paydial.": "Der Code stimmte nicht. Geben Sie den aktuell angezeigten Code ein, um Paydial weiter zu nutzen.",
    "That authenticator code wasn't right.": "Der Authenticator-Code stimmte nicht.",
    "The new password is the same as the current one.": "Das neue Passwort ist dasselbe wie das aktuelle.",
    "Password changed. Sign out your other devices too? Anyone signed in with the old password will be signed out. This device stays signed in.": "Passwort geändert. Auch Ihre anderen Geräte abmelden? Wer mit dem alten Passwort angemeldet ist, wird abgemeldet. Dieses Gerät bleibt angemeldet.",
    "Password changed. Your other devices are signed out.": "Passwort geändert. Ihre anderen Geräte sind abgemeldet.",
    "Turn off two-step sign-in? Your password alone will be enough to sign in again.": "Zwei-Faktor-Anmeldung ausschalten? Dann genügt wieder Ihr Passwort allein.",
    "Two-step sign-in is off.": "Die Zwei-Faktor-Anmeldung ist aus.",
    "Key copied. Paste it into your authenticator app.": "Schlüssel kopiert. Fügen Sie ihn in Ihre Authenticator-App ein.",
    "Couldn't copy. Select the key and copy it by hand.": "Kopieren nicht möglich. Markieren Sie den Schlüssel und kopieren Sie ihn manuell.",
    "Two-step sign-in is on. New sign-ins will ask for your authenticator code.": "Die Zwei-Faktor-Anmeldung ist aktiv. Neue Anmeldungen fragen nach Ihrem Authenticator-Code.",
    "Couldn't confirm it's you. Try again, or sign out and sign in with your password.": "Ihre Identität konnte nicht bestätigt werden. Versuchen Sie es erneut oder melden Sie sich mit Ihrem Passwort neu an.",
    "Couldn't confirm it's you, so app lock stays on.": "Ihre Identität konnte nicht bestätigt werden, die App-Sperre bleibt aktiv.",
    "App lock is off on this device.": "Die App-Sperre ist auf diesem Gerät aus.",
    "App lock wasn't turned on. Try again and confirm with Face ID, Touch ID or your passcode.": "Die App-Sperre wurde nicht eingeschaltet. Versuchen Sie es erneut und bestätigen Sie mit Face ID, Touch ID oder Gerätecode.",
    "App lock is on. You'll unlock Paydial when you come back to it.": "Die App-Sperre ist aktiv. Sie entsperren Paydial, wenn Sie zur App zurückkehren.",
    "Your account and all its shifts have been deleted.": "Ihr Konto und alle Schichten wurden gelöscht.",
    "You're back online. Sign in again to sync the changes on this device.": "Sie sind wieder online. Melden Sie sich erneut an, um die Änderungen auf diesem Gerät zu synchronisieren.",
    "You've been signed out. Sign in again to continue.": "Sie wurden abgemeldet. Melden Sie sich erneut an, um fortzufahren.",
    "Enter the 6-digit code from your authenticator app to finish signing in.": "Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein, um die Anmeldung abzuschließen.",
    "your name and currency aren't saved yet": "Ihr Name und Ihre Währung sind noch nicht gespeichert",
    "the server refused it": "der Server hat sie abgelehnt",
    "Clock out": "Ausstempeln",

    // CSV header
    "Pay": "Lohn",
    "Total": "Summe",

    // Footer, legal, language
    "Legal notice": "Impressum",
    "Privacy": "Datenschutz",
    "Language": "Sprache",
    "Estimates, not tax advice.": "Schätzungen, keine Steuerberatung.",
    "Sources:": "Quellen:",
    "Skip to content": "Zum Inhalt springen",
  };

  /* ---------- texts with numbers, dates or names ---------- */
  const P = [
    [/^Offline, (\d+) to sync$/, "Offline, $1 ausstehend"],
    [/^In (\d+) days$/, "In $1 Tagen"],
    [/^in (\d+) days$/, "in $1 Tagen"],
    [/^(today|tomorrow)$/, (m, w) => (w === "today" ? "heute" : "morgen")],
    [/^(\d+)(st|nd|rd|th) to (\d+)(st|nd|rd|th)$/, "$1. bis $3."],
    [/^The (\d+)(st|nd|rd|th)$/, "Am $1."],
    [/^(\d{1,2}:\d{2}) to (\d{1,2}:\d{2})$/, "$1 bis $2"],
    [/^\((\d+) min break\)$/, "($1 Min. Pause)"],
    [/^since (.+)$/, "seit $1"],
    [/^On shift at (.+) since (.+)$/, "Im Dienst bei $1 seit $2"],
    [/^On shift since (.+)$/, "Im Dienst seit $1"],
    [/^At (.+)$/, "Bei $1"],
    [/^You're off the clock, (.+)\. Clock in to:$/, "Sie sind ausgestempelt, $1. Einstempeln bei:"],
    [/^You're off the clock\. Clock in to:$/, "Sie sind ausgestempelt. Einstempeln bei:"],
    [/^Clocked in at (.+)\. The timer shows on all your devices\.$/, "Eingestempelt bei $1. Der Timer erscheint auf all Ihren Geräten."],
    [/^Someone signed in to your account on another device or browser on (.+)\.$/, "Am $1 hat sich jemand auf einem anderen Gerät oder Browser bei Ihrem Konto angemeldet."],
    [/^Last sign-in to your account: (.+)$/, "Letzte Anmeldung bei Ihrem Konto: $1"],
    [/^Clocked in\. The timer shows on all your devices\.$/, "Eingestempelt. Der Timer erscheint auf all Ihren Geräten."],
    [/^(.+) h worked, (.+)$/, "$1 Std. gearbeitet, $2"],
    [/^(.+) worked, (.+?)( \(ends next day\))?$/, (m, d, p, o) => `${d.replace(/(\d+)d/, "$1 T.").replace(/(\d+)h/, "$1 Std.").replace(/(\d+)m/, "$1 Min.")} gearbeitet, ${p}${o ? " (endet am nächsten Tag)" : ""}`],
    [/^(.+): worked (.+) hours(.*), (.+)$/, (m, d, h, by, p) => `${d}: ${h} Stunden gearbeitet${by.replace(/^ at /, " bei ").replace(/no job/g, "kein Job")}, ${p}`],
    [/^(.+): not worked\. Log a shift$/, "$1: nicht gearbeitet. Schicht eintragen"],
    [/^(.+), (\d+) jobs$/, "$1, $2 Jobs"],
    [/^(.+) h$/, "$1 Std."],
    [/^Clocked out\. Shift at (.+) saved\.(.*)$/, (m, j, r) => `Ausgestempelt. Schicht bei ${j} gespeichert.${tr(r.trim()) ? " " + tr(r.trim()) : ""}`],
    [/^Clocked out\. Shift saved\.(.*)$/, (m, r) => `Ausgestempelt. Schicht gespeichert.${r ? " " + tr(r.trim()) : ""}`],
    [/^Shift at (.+) (saved|updated)\. (.+) h, (.+)\.$/, (m, j, s, h, p) => `Schicht bei ${j} ${s === "saved" ? "gespeichert" : "aktualisiert"}. ${h} Std., ${p}.`],
    [/^Shift (saved|updated)\. (.+) h, (.+)\.$/, (m, s, h, p) => `Schicht ${s === "saved" ? "gespeichert" : "aktualisiert"}. ${h} Std., ${p}.`],
    [/^(.+) h, (.+)\.$/, "$1 Std., $2."],
    [/^You've been clocked in for (.+)\. If you forgot to clock out, set the real end time before saving\.$/, "Sie sind seit $1 eingestempelt. Falls Sie das Ausstempeln vergessen haben, tragen Sie vor dem Speichern das richtige Ende ein."],
    [/^That's a (.+) shift\. Check the start and end times\.$/, "Das ist eine Schicht von $1. Prüfen Sie Beginn und Ende."],
    [/^This overlaps your (.*)shift from (.+) to (.+) that day\. Check the times\.$/, "Das überschneidet sich mit Ihrer Schicht $1von $2 bis $3 an diesem Tag. Prüfen Sie die Zeiten."],
    [/^Add the hourly pay for (.+)\.$/, "Tragen Sie den Stundenlohn für $1 ein."],
    [/^The hourly pay for (.+) is too high\. Check it\.$/, "Der Stundenlohn für $1 ist zu hoch. Bitte prüfen."],
    [/^You've added "(.+)" twice\. Give each job a different name\.$/, "Sie haben „$1“ doppelt eingetragen. Geben Sie jedem Job einen eigenen Namen."],
    [/^Jobs saved\. Your (\d+) earlier shifts? went under (.+)\.$/, "Jobs gespeichert. Ihre $1 früheren Schichten wurden $2 zugeordnet."],
    [/^(\d+) change\(s\) haven't synced yet and will be lost if you sign out now\. Sign out anyway\?$/, "$1 Änderung(en) sind noch nicht synchronisiert und gehen verloren, wenn Sie sich jetzt abmelden. Trotzdem abmelden?"],
    [/^(\d+) changes? couldn't be saved \((.+)\)\. They're kept on this device\. Try again, or discard them\.$/, (m, n, why) => `${n} Änderung(en) konnten nicht gespeichert werden (${tr(why)}). Sie bleiben auf diesem Gerät. Erneut versuchen oder verwerfen.`],
    [/^Discard (\d+) unsaved changes?\? They'll be removed from this device\.$/, "$1 nicht gespeicherte Änderung(en) verwerfen? Sie werden von diesem Gerät entfernt."],
    [/^This password has appeared (.+) times? in data leaks from other websites, so attackers try it first\. Choose a different one\.$/, "Dieses Passwort kam schon $1-mal in Datenlecks anderer Websites vor; Angreifer probieren es zuerst. Wählen Sie ein anderes."],
    [/^Too many wrong passwords\. Wait (\d+) seconds, then try again\.$/, "Zu viele falsche Passwörter. Warten Sie $1 Sekunden und versuchen Sie es dann erneut."],
    [/^Too many wrong codes\. Wait (\d+) seconds, then try the code showing now\.$/, "Zu viele falsche Codes. Warten Sie $1 Sekunden und verwenden Sie dann den aktuellen Code."],
    [/^Your email isn't confirmed yet\. We've sent a new code to (.+)\.$/, "Ihre E-Mail-Adresse ist noch nicht bestätigt. Wir haben einen neuen Code an $1 gesendet."],
    [/^(.+) already has an account, so no code was sent\. Sign in with its password, or tap “Forgot password\?” to set a new one\.$/, "Für $1 gibt es schon ein Konto, daher wurde kein Code gesendet. Melden Sie sich mit dem Passwort an oder tippen Sie auf „Passwort vergessen?“."],
    [/^Enter the code we sent to (.+)\. \(Already have an account\? Sign in instead\.\)(.*)$/, (m, e, r) => `Geben Sie den Code ein, den wir an ${e} gesendet haben. (Sie haben schon ein Konto? Dann melden Sie sich an.)${r ? " " + tr(r.trim()) : ""}`],
    [/^If (.+) has an account, we've sent it a code\. Enter it with your new password\.(.*)$/, (m, e, r) => `Falls ${e} ein Konto hat, haben wir einen Code gesendet. Geben Sie ihn mit Ihrem neuen Passwort ein.${r ? " " + tr(r.trim()) : ""}`],
    [/^Not there after a minute\? Check Spam and Promotions, and use the newest email\.$/, "Nach einer Minute nichts da? Sehen Sie im Spam- und Werbeordner nach und verwenden Sie die neueste E-Mail."],
    [/^Send a new code \((\d+)s\)$/, "Neuen Code senden ($1 s)"],
    [/^Signed in as (.+)$/, "Angemeldet als $1"],
    [/^Delete your account and all (\d+) shift\(s\) for good\? This can't be undone\. Export a CSV first if you want a copy\.$/, "Ihr Konto und alle $1 Schicht(en) endgültig löschen? Das kann nicht rückgängig gemacht werden. Exportieren Sie vorher eine CSV-Datei, wenn Sie eine Kopie möchten."],
    [/^Couldn't delete the account: (.+)$/, "Das Konto konnte nicht gelöscht werden: $1"],
    // Paydays and the setup sheet
    [/^(.+), so far, incl\. this shift$/, "$1, bisher, inkl. dieser Schicht"],
    [/^(.+), so far$/, "$1, bisher"],
    [/^(.+), finished$/, "$1, abgeschlossen"],
    [/^of (.+) gross$/, "von $1 brutto"],
    [/^Main job, class (.+)$/, "Hauptjob, Klasse $1"],
    [/^(Minijob rules|Main job, class [IV]+|Second job, class VI): tax (.+), insurance (.+)$/, (m, r, t, i) => `${tr(r)}: Steuer ${t}, Sozialabgaben ${i}`],
    [/^ ?\(removed\)$/, " (entfernt)"],
    [/^To your bank account on$/, "Auf Ihr Konto am"],
    [/^Gross pay on$/, "Brutto am"],
    [/^\((today|tomorrow|in \d+ days)\), from (.+?)(, so far)?\.$/, (m, w, j, s) => `(${tr(w)}), von ${j.replace(/ and /g, " und ")}${s ? ", bisher" : ""}.`],
    [/^Now: (.+) – (.+), paid (.+?)( \(the (\d+)(st|nd|rd|th) is a weekend or public holiday, so it comes the working day before\))?\.$/,
      (m, a, b, c, moved, d) => `Aktuell: ${a} – ${b}, Auszahlung ${c}${moved ? ` (der ${d}. ist ein Wochenende oder Feiertag, daher am Werktag davor)` : ""}.`],
    [/^Your tax class: ([IV]+) \(your partner: ([IV]+)\)$/, "Ihre Steuerklasse: $1 (Ihr Partner: $2)"],
    [/^Your tax class: ([IV]+)$/, "Ihre Steuerklasse: $1"],
    [/^Using tax class ([IV]+) from your payslip$/, "Steuerklasse $1 laut Lohnabrechnung"],
    [/^Based on your answers we'd suggest class ([IV]+)\. If your payslip shows ([IV]+), that's what your employer uses\.$/, "Nach Ihren Antworten würden wir Klasse $1 vorschlagen. Wenn auf Ihrer Lohnabrechnung $2 steht, verwendet Ihr Arbeitgeber diese."],
    [/^Wage tax \(Lohnsteuer\), class ([IV]+)$/, "Lohnsteuer, Klasse $1"],
    [/^Church tax \((.+)\)$/, "Kirchensteuer ($1)"],
    [/^Gives (.+) net\. You keep (.+) of your gross\.$/, "Ergibt $1 netto. Ihnen bleiben $2 vom Brutto."],
    [/^You keep (.+) of your gross\. (.+) a year\.$/, "Ihnen bleiben $1 vom Brutto. $2 im Jahr."],
    [/^An estimate for planning, using the official (\d+) rules\. A payslip can differ by a few euros, for example with one-off payments or allowances on your tax record\.$/, "Eine Schätzung zur Planung nach den amtlichen Regeln für $1. Ihre Lohnabrechnung kann um einige Euro abweichen, etwa durch Einmalzahlungen oder Freibeträge."],
    [/^(\d+) rates, updated (.+?)\.(.*)$/, (m, y, d, r) => `Werte für ${y}, Stand ${d}.${r ? " " + r.trim().split(/(?<=\.) /).map(tr).join(" ") : ""}`],
    [/^Couldn't reach the server, so this is the copy saved on this device\.$/, "Server nicht erreichbar, daher die auf diesem Gerät gespeicherte Kopie."],
    [/^The (\d+) rates aren't published yet, so these are the latest available\.$/, "Die Werte für $1 sind noch nicht veröffentlicht; dies sind die neuesten verfügbaren."],
    [/^(Updating live while you're on shift\. )?Take-home estimates after tax and insurance\.(.*)$/, (m, live, rest) =>
      (live ? "Wird während Ihrer Schicht laufend aktualisiert. " : "") + "Geschätzter Nettolohn nach Steuern und Sozialabgaben." +
      (rest ? " " + rest.trim().split(/(?<=\.) (?=[A-Z])/).map(tr).join(" ") : "")],
    [/^Your (\w+) amounts are treated as euros\.$/, "Ihre Beträge in $1 werden als Euro gerechnet."],
    [/^Your minijobs together are over (.+) this month, so they may count as insurable jobs\. Check with your employers\.$/, "Ihre Minijobs liegen zusammen diesen Monat über $1 und könnten daher versicherungspflichtig sein. Klären Sie das mit Ihren Arbeitgebern."],
    [/^Pay for (.+) uses the (\d+) rates until the new ones are published\.$/, "Für $1 gelten die Werte von $2, bis die neuen veröffentlicht sind."],
    // Calculator notes
    [/^Above (.+) € a month this is no longer a minijob, so it's calculated as a part-time job\.$/, (m, a) => `Über ${num(a)} € im Monat ist das kein Minijob mehr; berechnet wird daher eine Teilzeitstelle.`],
    [/^Up to (.+) € a month the job counts as a minijob\.$/, (m, a) => `Bis ${num(a)} € im Monat gilt der Job als Minijob.`],
    [/^Apprentices earning up to (.+) € a month pay no social insurance: the employer pays it all\.$/, (m, a) => `Auszubildende mit bis zu ${num(a)} € im Monat zahlen keine Sozialabgaben; der Arbeitgeber trägt alles.`],
    [/^Between (.+) € and (.+) € a month \(midijob range\) you pay reduced social insurance, but keep full cover\.$/, (m, a, b) => `Zwischen ${num(a)} € und ${num(b)} € im Monat (Übergangsbereich, Midijob) zahlen Sie ermäßigte Sozialabgaben bei vollem Versicherungsschutz.`],
    [/^Minijob pay is normally tax-free for you: the employer pays a (.+)% flat tax\.$/, (m, a) => `Minijob-Lohn ist für Sie normalerweise steuerfrei; der Arbeitgeber zahlt ${num(a)} % Pauschalsteuer.`],
    [/^§ 32a EStG \(income tax tariff (\d+)\)$/, "§ 32a EStG (Einkommensteuertarif $1)"],
    [/^Social insurance figures (\d+) \(Bundesregierung\)$/, "Rechengrößen der Sozialversicherung $1 (Bundesregierung)"],
    [/^Mini- and midijob limits (\d+) \(Deutsche Rentenversicherung\)$/, "Mini- und Midijob-Grenzen $1 (Deutsche Rentenversicherung)"],
    [/^Wage tax flowchart (\d+) \(BMF\)$/, "Programmablaufplan Lohnsteuer $1 (BMF)"],
  ];

  // Numbers inside sentences from the calculator: 603.01 -> 603,01 and 2000 -> 2.000.
  function num(s) { const n = Number(s); return Number.isFinite(n) ? n.toLocaleString("de-DE", { maximumFractionDigits: 2 }) : s; }

  const memo = new Map();
  function tr(s) {
    if (!s) return s;
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    const core = s.trim().replace(/\s+/g, " ");
    if (!core || !/[A-Za-z]/.test(core)) return s;
    if (memo.has(core)) return lead + memo.get(core) + trail;
    let out = DE[core];
    if (out === undefined) {
      for (const [re, rep] of P) {
        if (re.test(core)) { out = core.replace(re, rep); break; }
      }
    }
    if (out === undefined) out = core;
    memo.set(core, out);
    return lead + out + trail;
  }
  api.t = tr;

  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE"]);
  const ATTRS = ["placeholder", "aria-label", "title", "alt"];
  const skip = (el) => !el || SKIP.has(el.tagName) || (el.closest && el.closest('[translate="no"]'));
  function textNode(n) {
    if (skip(n.parentElement)) return;
    const t = tr(n.data);
    if (t !== n.data) n.data = t;
  }
  function element(el) {
    if (skip(el)) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); }
    }
  }
  function tree(root) {
    if (root.nodeType === 3) { textNode(root); return; }
    if (root.nodeType !== 1) return;
    element(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) textNode(n); else element(n); }
  }
  tree(document.body);
  document.title = tr(document.title);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") textNode(m.target);
      else if (m.type === "attributes") element(m.target);
      else m.addedNodes.forEach(tree);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  new MutationObserver(() => { const t = tr(document.title); if (t !== document.title) document.title = t; })
    .observe(document.querySelector("title"), { childList: true, characterData: true, subtree: true });

  // Questions the app asks with the browser's own boxes.
  const ask = window.confirm.bind(window), tell = window.alert.bind(window);
  window.confirm = (m) => ask(tr(String(m)));
  window.alert = (m) => tell(tr(String(m)));
})();
