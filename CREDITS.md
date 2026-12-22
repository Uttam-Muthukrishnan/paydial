# Credits and third-party notices

Verdiento is © 2026 Uttam Muthukrishnan. All rights reserved (see [LICENSE](LICENSE)). It builds on the following work, used under each one's own licence.

## Loaded by the app

| Component | Used for | Author | License |
|---|---|---|---|
| [supabase-js](https://github.com/supabase/supabase-js) 2.45.4 | Talking to Supabase Auth, the database and Realtime. Kept in this site (vendor/supabase.js) with a Subresource Integrity hash, so no request goes to a CDN. | Supabase, Inc. | MIT |
| [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) | All interface text. Designed by the Braille Institute for readability. Kept in vendor/fonts, not loaded from Google. | The Atkinson Hyperlegible Project Authors | SIL Open Font License 1.1 |
| [Atkinson Hyperlegible Mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono) | Timers and codes | The Atkinson Hyperlegible Project Authors | SIL Open Font License 1.1 |
| [Capacitor](https://capacitorjs.com) 9 with the App, Local Notifications, Splash Screen, Status Bar, Privacy Screen, Share, Filesystem and Haptics plugins | The Android and iPhone apps: native shell, reminders, the cover in the app switcher, sharing exports, vibration | Ionic | MIT |
| [capacitor-native-biometric](https://github.com/Cap-go/capacitor-native-biometric) | App lock with Face ID, Touch ID or fingerprint in the store apps (used unmodified) | Capgo | Mozilla Public License 2.0 |
| [@capacitor/assets](https://github.com/ionic-team/capacitor-assets) | Making the store icons and splash screens (development only, not shipped) | Ionic | MIT |

## Services

| Service | Used for |
|---|---|
| [Claude API](https://platform.claude.com) by Anthropic | Optional AI answers in the assistant, with web search on official German websites. Only after the owner sets it up and the user agrees. |
| [Supabase](https://supabase.com) | Postgres database, row-level security, Auth (email codes, TOTP), Realtime |
| [GitHub Pages](https://pages.github.com) | Hosting the site |
| [GitHub Actions](https://github.com/features/actions) | Checks, uptime monitoring and database keep-alive |
| [Pwned Passwords](https://haveibeenpwned.com/Passwords) by Troy Hunt | Refusing passwords seen in data breaches. Only the first 5 characters of a SHA-1 hash are sent (k-anonymity). Data licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |

## Standards and references

- [Web App Manifest](https://www.w3.org/TR/appmanifest/) and [Service Workers](https://www.w3.org/TR/service-workers/) (W3C): installable, offline app
- [Web Authentication (WebAuthn)](https://www.w3.org/TR/webauthn-2/) (W3C): the optional Face ID / Touch ID app lock
- [RFC 6238 (TOTP)](https://www.rfc-editor.org/rfc/rfc6238): authenticator-app codes for two-step sign-in
- [Content Security Policy Level 3](https://www.w3.org/TR/CSP3/) and [Subresource Integrity](https://www.w3.org/TR/SRI/) (W3C)
- [Arbeitszeitgesetz (ArbZG)](https://www.gesetze-im-internet.de/arbzg/): break, 10-hour and rest-time hints
- [MiLoG § 17](https://www.gesetze-im-internet.de/milog/__17.html): what a timesheet has to record
- [OWASP: CSV Injection](https://owasp.org/www-community/attacks/CSV_Injection): the export formula guard
- [NIST SP 800-63B](https://pages.nist.gov/800-63-3/sp800-63b.html): password guidance (length over complexity, breached-password screening)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [MFA](https://supabase.com/docs/guides/auth/auth-mfa) guides
- [Mermaid](https://mermaid.js.org): diagrams in the documentation, rendered by GitHub
