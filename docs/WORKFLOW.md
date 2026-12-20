# How changes reach the live app

The live app only changes when the owner approves.

| | Live app | Preview |
|---|---|---|
| Address | https://uttam-muthukrishnan.github.io/paydial/ | https://uttam-muthukrishnan.github.io/punchcard-preview/ |
| Code | `main` branch of this repo | `develop` branch, published to the `punchcard-preview` repo |

Paydial grew out of [Punchcard](https://github.com/Uttam-Muthukrishnan/punchcard), which carries on unchanged as its own app at https://uttam-muthukrishnan.github.io/punchcard/. The two use the same accounts and database, but keep their saved data on a device apart.
| Who uses it | Everyone | Only for trying out new work |

```mermaid
flowchart LR
    W[New work] --> D[develop branch]
    D --> P[Preview site]
    P --> R{Owner approves?}
    R -- yes --> PR[Pull request develop → main<br/>merged by the owner] --> L[Live app updates]
    R -- no --> W
```

1. New features (such as the German tax tools in [ideas/german-tax-original.md](ideas/german-tax-original.md)) are built on `develop`.
2. `develop` is published to the preview address to try on a phone or laptop.
3. When the owner approves, a pull request from `develop` into `main` is merged. GitHub Pages then updates the live app within a minute.
4. `main` is protected: changes can only arrive through a pull request, never a direct push.

## What the preview shares with the live app

- **Kept apart:** sign-in on that device, the saved copy of shifts, unsynced changes, offline files and the app lock. Using the preview never signs you out of, or changes, the live app on the same phone.
- **Shared:** the Supabase database and accounts. Signing in to the preview shows your real shifts, and anything saved there is saved for real. Database changes (`supabase.sql`) for new work are only run after approval.
- A blue strip at the top of every preview screen marks it as the preview.
