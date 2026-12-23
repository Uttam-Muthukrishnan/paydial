# German payroll API

A small, free, independent API for working out take-home pay in Germany:
**gross to net (Brutto → Netto)**, **net to gross**, and a **tax class finder**.
It covers wage tax (Lohnsteuer), solidarity surcharge, church tax, and the
employee's pension, unemployment, health and long-term care insurance, for
every common kind of job.

Verdiento uses it for the **Tax & net pay** screen, but it doesn't depend on
Verdiento. Any website, app or script can use it.

> Results are estimates for planning. They follow the official 2026 rules and
> match published 2026 wage tax check values, but
> they are not a payslip or tax advice.

## What's in it

| File | What it is |
|---|---|
| [`api/v1/index.json`](../api/v1/index.json) | Lists the years available and which is the latest. Start here. |
| [`api/v1/de/2026.json`](../api/v1/de/2026.json) | Every 2026 figure: tax brackets, allowances, insurance rates and ceilings, minijob and midijob limits, church tax by state, with links to the official sources. |
| [`api/v1/de-payroll.js`](../api/v1/de-payroll.js) | The calculator. No dependencies; works in any browser and in Node.js. |
| [`tests/de-payroll.test.js`](../tests/de-payroll.test.js) | Checks the calculator against known results. Runs on every change. |

They're served from GitHub Pages, which allows requests from any website (CORS `*`):

| | Base URL |
|---|---|
| Live | `https://uttam-muthukrishnan.github.io/paydial/api/v1/` |
| Preview | `https://uttam-muthukrishnan.github.io/paydial-preview/api/v1/` |

## How it updates itself

```mermaid
flowchart LR
  A[New year's figures<br/>announced by law] --> B[Add api/v1/de/2027.json<br/>and list it in index.json]
  B --> C[Push: checks run]
  C --> D[GitHub Pages publishes]
  D --> E[Every app reads index.json<br/>on next open]
  E --> F[1 January: apps pick<br/>the 2027 file by date]
```

- Apps never hard-code figures. Each time they open the calculator they fetch
  `index.json`, then the rates file for **today's date**. Publishing a new file
  updates every app at once, with no app update.
- A new year's file can be published early: apps keep using the current year
  until 1 January, then switch over by themselves.
- If a year's file is missing, apps use the latest one and say so.
- Offline, Verdiento uses the copy it saved last time and says so.
- The [rules workflow](../.github/workflows/rates.yml) runs every Monday. It opens one
  GitHub issue if a source page changed, a review is due, a year's file is still
  provisional in February, or (from 1 December) next year's file is missing.
- A file with `"status": "provisional"` has decided insurance figures but older
  wage tax tables. `wageTax.insuranceFigures` then holds the figures those tables use.

Tax figures change by law, usually once a year, so the API doesn't scrape
websites. A person checks the new figures against the official sources and
publishes them. That keeps the numbers trustworthy.

## Job categories

| `category` | Who | Rules applied |
|---|---|---|
| `employee` | Full-time employees | Normal wage tax and all four insurances. |
| `parttime` | Part-time employees | The same, and midijob rules between €603.01 and €2,000 a month. |
| `minijob` | Minijobs up to €603 a month | No wage tax for you (the employer pays a 2% flat tax). Only 3.6% pension unless you opted out. Above €603 it's treated as part-time. |
| `student` | Working students (Werkstudent) | Only pension insurance through the job. Health insurance is paid separately at the student rate. |
| `apprentice` | Apprentices (Azubi) | Normal rules, but never a minijob or midijob. Up to €325 a month the employer pays all insurance. |

Any category up to €603 a month (except apprentices) uses minijob rules.

## Use it in a web page

```html
<script src="https://uttam-muthukrishnan.github.io/paydial/api/v1/de-payroll.js"></script>
<script>
  (async () => {
    const rates = await GermanPayroll.loadRates({
      base: "https://uttam-muthukrishnan.github.io/paydial/api/v1/",
    });
    const r = GermanPayroll.calculate({
      category: "employee", gross: 3500, taxClass: 1, state: "BE", age: 30,
    }, rates);
    console.log(r.monthly.net);      // 2333.25
    console.log(r.monthly.wageTax);  // 405.5
  })();
</script>
```

## Use it in Node.js

Copy `de-payroll.js` and a rates file, or fetch them:

```js
const GermanPayroll = require("./de-payroll.js");
const rates = require("./de/2026.json");

GermanPayroll.calculate({ category: "parttime", gross: 1200, age: 24 }, rates);
GermanPayroll.grossForNet(2000, { category: "employee", age: 30 }, rates);
GermanPayroll.findTaxClass({ married: true, partnerWorks: true, yourShare: 0.7 });
```

## Reference

### `calculate(input, rates)`

| Input | Default | Meaning |
|---|---|---|
| `gross` | 0 | Gross pay a month, in euros. |
| `category` | `"employee"` | One of the job categories above. |
| `taxClass` | 1 | Tax class 1 to 6. |
| `state` | `"BE"` | Two-letter state code (`BW`, `BY`, `BE`, `BB`, `HB`, `HH`, `HE`, `MV`, `NI`, `NW`, `RP`, `SL`, `SN`, `ST`, `SH`, `TH`). It changes church tax (8% in Bavaria and Baden-Württemberg, 9% elsewhere) and care insurance (Saxony). The city doesn't change income tax. |
| `church` | false | Church member: pays church tax. |
| `age` | 25 | From 23, people without children pay the care insurance surcharge. |
| `children` | 0 | Children: lower care insurance from the 2nd child, and child allowances for the solidarity surcharge and church tax. |
| `childAllowanceCounter` | worked out | Child allowance counter from your tax record, if you know it. |
| `healthAdditionalRate` | average (2.9%) | Your health fund's extra rate as a fraction, e.g. `0.025`. |
| `minijobPensionOptOut` | false | Minijob: opted out of pension insurance. |
| `fullContributions` | false | The regular monthly pay (all jobs together) is above the midijob range. A single month that happens to be in the range then pays full contributions. |
| `taxFree` | 0 | Part of `gross` that is free of tax, such as bonuses for night, Sunday and holiday work (§ 3b EStG). |
| `insuranceFree` | same as `taxFree` | Part of `gross` that is free of contributions (§ 1 SvEV: only up to 25 € of basic pay an hour). |

It returns:

```js
{
  year: 2026,
  appliedRules: "regular" | "midi" | "minijob" | "student" | "apprentice",
  monthly: { gross, wageTax, solidarity, church, taxes, pension, unemployment,
             health, care, insurance, net, employerContributions, employerCost },
  yearly:  { /* the same, times 12 */ },
  netRatio: 0.667,          // net ÷ gross
  details: { insuranceBase, totalInsuranceBase, employeeRates, churchRate, taxableIncomeYearly,
             provisionAllowanceYearly, allowancesYearly },
  notes: ["Plain-English notes about the rules that applied"],
  estimate: true
}
```

### `grossForNet(targetNet, input, rates)`

Finds the lowest gross pay that gives at least `targetNet` a month. Returns the
same result as `calculate`.

### `findTaxClass(answers)`

| Answer | Meaning |
|---|---|
| `secondJob` | This is a second job next to a main job (class VI). |
| `married` | Married or in a civil partnership. |
| `partnerWorks` | The partner earns money too. |
| `yourShare` | Your share of the couple's combined pay, 0 to 1. |
| `singleParent` | Single and raising a child who lives with you (class II). |

Returns `{ taxClass, partnerClass?, why }`.

### `loadRates({ base, date, year, country })`

Fetches `index.json` from `base` and the right rates file for `year` or `date` (default:
today). The result has `exactYear: false` when that year's file isn't published
yet and the latest is used instead.

### `payPeriod(date, schedule)` and `openPayPeriods(date, schedule)`

Each job can have its own pay period and payday. `schedule` is:

| Field | Meaning |
|---|---|
| `periodEnd` | Day the pay period ends: `0` for the last day of the month (calendar month), or `1`–`28` (e.g. `15` for "16th to 15th"). |
| `payDay` | Day of the month you're paid: `0` for the last day, or `1`–`31` (moved to the month's last day in shorter months). The first such day on or after the period's end. |
| `weekendEarlier` | Default `true`: a payday on a weekend or a nationwide public holiday (New Year, Good Friday, Easter Monday, 1 May, Ascension, Whit Monday, 3 October, Christmas) moves to the working day before. State-only holidays are not counted. |

`payPeriod` returns the period containing `date`:
`{ start, end, payday, taxYear }` (dates as `YYYY-MM-DD`; `taxYear` is the year the period ends, whose rates apply).

`openPayPeriods` returns every period not paid yet on `date`: finished periods whose payday is still to come, then the current one (`current: true`).

```js
GermanPayroll.openPayPeriods("2027-01-05", { periodEnd: 0, payDay: 15 });
// [ { start: "2026-12-01", end: "2026-12-31", payday: "2027-01-15", current: false, ... },
//   { start: "2027-01-01", end: "2027-01-31", payday: "2027-02-15", current: true, ... } ]
```

### `incomeTax(taxableIncome, rates)`

The income tax tariff of § 32a EStG for one person, in whole euros.

## How the numbers are worked out

1. **Insurance:** the employee's half of each rate, up to the monthly ceilings
   (pension and unemployment €8,450, health and care €5,812.50). Care insurance
   adds 0.6% without children from age 23, and takes off 0.25% for each child
   from the 2nd to the 5th. In Saxony the employee pays 0.5% more. In the
   midijob range the employee's share uses the reduced base of § 20 Abs. 2a SGB IV
   (factor F 0.6619). There the 0.6% surcharge is taken from the total base, the discount for
   children from the employee's. Every part is rounded on its own.
2. **Wage tax:** yearly pay minus the employee allowance (€1,230), the special
   expenses allowance (€36), the single-parent relief in class II (€4,260, plus
   €240 per further child) and the insurance allowance (Vorsorgepauschale).
   Then the § 32a tariff: class III uses splitting; classes V and VI use the
   special § 39b table. Divided by 12.
3. **Solidarity surcharge:** 5.5%, but only on yearly wage tax above €20,350
   (€40,700 in class III), phased in at 11.9% of the amount above.
4. **Church tax:** 8% or 9% of the wage tax, after child allowances.

## Adding next year's figures

2027 is in place as a provisional file: once the 2027 tax tariff and the BMF's program are
published, update `incomeTax`, `solidarity` and `wageTax`, remove `wageTax.insuranceFigures`
and `provisional`, and set `status` to `final`. For later years:

1. Copy the latest `api/v1/de/<year>.json` to the new year.
2. Update every figure from the official sources (tax tariff, allowances,
   insurance rates and ceilings, minijob limit, midijob factor F) and the
   `sources`, `year`, `validFrom`, `validTo` and `updated` fields.
3. Add the new year to `index.json`, set `latest`, and update `updated`.
4. Add the new file to `SHELL` in `sw.js` and bump the cache number.
5. Add the BMF's check values to `tests/de-payroll.test.js`.
6. Push to `develop`, check the preview, then merge.

## Sources

- [§ 32a EStG, income tax tariff](https://www.gesetze-im-internet.de/estg/__32a.html)
- [Social insurance figures 2026, Federal Government](https://www.bundesregierung.de/breg-de/aktuelles/beitragsbemessungsgrenzen-2386514)
- [Mini- and midijob limits 2026, Deutsche Rentenversicherung](https://www.deutsche-rentenversicherung.de/DRV/DE/Ueber-uns-und-Presse/Presse/Meldungen/2026/260223-minijob-midijob-verdienstgrenzen-steigen.html)
- [Wage tax flowcharts 2026, Federal Ministry of Finance](https://www.bundesfinanzministerium.de/Content/DE/Downloads/Steuern/Steuerarten/Lohnsteuer/Programmablaufplan/2025-11-12-PAP-2026-bmf-schreiben.pdf?__blob=publicationFile&v=4)
- [Solidarity surcharge thresholds 2026, TK](https://www.tk.de/firmenkunden/service/fachthemen/fachthema-beitraege/solidaritaetszuschlag-2075802)
