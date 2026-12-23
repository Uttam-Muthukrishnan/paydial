# Verdiento on its own address

How to move the website and the app from GitHub to an address of their own, for example `https://verdiento.de`.

| Address | What is there |
|---|---|
| `https://your-domain.de/` | The project website |
| `https://your-domain.de/app/` | The app |
| `https://your-domain.de/app/legal.html` | Legal notice and privacy policy |

The project is prepared for this. One command makes a folder with everything the server needs, and nothing it doesn't: no tests, no documents, no database scripts.

**Why move:** GitHub Pages [isn't meant for commercial online services, or for sending passwords](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), and it can't send the security headers a finance app should have.

## What it costs

| | Price | |
|---|---|---|
| Hetzner Webhosting S | €1.60 a month plus VAT | Servers in Germany, mailboxes included. Check the setup fee when ordering |
| A .de domain | about €6 a year | Ordered together with the hosting |
| Supabase Pro | from $25 a month | Only once there are real customers: daily backups, and the database never pauses |

Prices as of 23 December 2026. Any other web host with Apache and SFTP works too; then change the company under `HOST` in `scripts/build-site.mjs`, because the privacy policy names it.

## Step 1: Order

1. Check that the name is free: [denic.de](https://www.denic.de/webwhois/) for the domain, [DPMAregister](https://register.dpma.de) and [EUIPO](https://www.euipo.europa.eu/) for trademarks.
2. Order the domain and the hosting package, in your own name.
3. In the Hetzner account, accept the data processing agreement (Auftragsverarbeitungsvertrag).
4. In the hosting settings (konsoleH), switch on the free certificate (Let's Encrypt) for the domain **and** for the one with `www`. Wait until `https://your-domain.de` opens without a warning. **Do this before step 4:** from the first visit on, browsers only accept the encrypted address for a year.
5. Create a mailbox, for example `kontakt@your-domain.de`.

## Step 2: Fill in the legal notice

German law requires a name and a postal address. Fill in every `[field]` in [`legal.html`](../legal.html), in the German and the English part, and have it checked by a lawyer. As long as one field is empty, the finished website tells search engines to stay away.

The two fields about Hetzner are in `scripts/build-site.mjs` (`HOST`). Remove the brackets once the agreement is accepted.

## Step 3: Tell the database about the new address

In Supabase, **Authentication → URL Configuration → Redirect URLs**, add `https://your-domain.de/app/`.

Leave the addresses that are already there, and leave the **Site URL** as it is while Punchcard and the version on GitHub are still in use. All of them share this project.

## Step 4: Make the website and upload it

```powershell
npm run site -- your-domain.de
```

This makes the folder `dist`. It also lists the fields that are still empty.

Upload **everything inside** `dist` to the folder `public_html` on the server, with a program such as FileZilla or WinSCP: SFTP, port 22. The server name, user and password are in konsoleH under "(S)FTP/SSH". Two things start with a dot and are easy to miss: `.htaccess` and `.well-known`. In FileZilla: Server → Force showing hidden files.

## Step 5: Check

- [ ] `http://your-domain.de` and `https://www.your-domain.de` both end up at `https://your-domain.de/`
- [ ] The website shows the live app inside the phone, and the QR code opens the demo
- [ ] Signing up, signing in and resetting the password work, with the email arriving
- [ ] A made-up address such as `/abc` shows "Diese Seite gibt es nicht"
- [ ] [securityheaders.com](https://securityheaders.com) gives a good grade

## Step 6: What else knows the address

Only what is in use:

| Where | What to enter |
|---|---|
| Supabase, Edge Functions → Secrets | `SITE_ORIGINS` = `https://your-domain.de` (the assistant, the website chat and invoices answer only to known addresses) |
| Mollie, your app | Redirect address `https://your-domain.de/app/`, and the same in the secret `MOLLIE_REDIRECT` |
| `config.js`, `siteUrl` | `https://your-domain.de/app/`, before the next version of the phone apps |
| GitHub, Settings → Secrets and variables → Actions → Variables | `SITE_URL` = `https://your-domain.de/app/`, so the regular check looks at the new address |
| Store entries | The addresses in [STORE.md](STORE.md) |

## What moves along, and what doesn't

- **In the database, so it is simply there:** account, password, two-step sign-in, jobs, shifts, paydays, settings.
- **Only on the device, so enter it again:** tax details, monthly goal, app lock, language, light or dark. Save invoices as PDFs first. A browser keeps these per address, and no website can read those of another.
- **Before switching, open the old app once with a connection,** so nothing is still waiting to be sent.

## Later changes

Make the folder again and upload it again. Installed apps pick up the new version by themselves.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Internal Server Error" on every page | The server doesn't accept one of the rules. Rename `.htaccess` on the server to `htaccess-off`: the website works again, without the security headers. Then ask the host which rule it was (error log in konsoleH). |
| A certificate warning | The certificate isn't ready, or not for `www`. Look in konsoleH. |
| The browser says "too many redirects" | The host is set to redirect to `www` itself. Switch that off in konsoleH. |
| No sign-up email arrives | Supabase, **Authentication → Logs**. The email settings are described in [SETUP.md](SETUP.md). |

## How this is tested

`node tests/own-site.test.mjs` makes the website for a test address and opens it in a real browser with the same security headers. On GitHub, `tests/own-site-server.sh` also puts it on a real Apache web server and checks every rule. Neither can check Hetzner's own servers, so step 5 matters.
