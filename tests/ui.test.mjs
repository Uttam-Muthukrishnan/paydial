// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Uses the app the way a person would, in a real browser with a fake server, and fails on any script error.
// Run with: node tests/ui.test.mjs   (needs Chrome or Edge; Node 22 or newer; no packages)
// Faster: run parts side by side, for example "node tests/ui.test.mjs 1/3", "2/3" and "3/3".
import assert from "node:assert/strict";
import { tempSlip } from "./slip-pdf.mjs";
import { person, start, wait } from "./browser.mjs";

const b = await start();
let passed = 0, failed = 0, count = 0;
const [part, parts] = (process.argv[2] || "1/1").split("/").map(Number);
const first = (e) => String(e).split("\n").slice(0, 2).join(" ");
const open = (p) => p.until(() => { const a = document.querySelector("#app"); return a && !a.hidden && document.querySelector("#splash").hidden; }, 15000); // a browser that has only just started can be slow
const db = (p) => p.eval(() => JSON.parse(localStorage.getItem("mockdb")));
async function test(name, opts, fn) {
  if (count++ % parts !== part - 1) return;
  let p;
  try {
    p = await b.page(opts);
    await fn(p);
    const errors = p.errors.filter((e) => !/bad HTTP response|ServiceWorker/i.test(e));
    assert.equal(errors.length, 0, "script errors");
    passed++; console.log(`ok    ${name}`);
  } catch (e) { failed++; process.exitCode = 1; console.error(`FAIL  ${name}\n      ${String(e.message).slice(0, 600)}\n      errors: ${p ? [...new Set(p.errors.map(first))].join(" | ") : ""}`); }
  if (p) await p.close();
}
const set = (p, sel, v) => p.eval((s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, sel, v);

for (const lang of ["en", "de"]) for (const [size, o] of [["phone", {}], ["small phone", { width: 320, height: 640 }], ["desktop", { width: 1280, height: 900 }]]) {
  await test(`opens and fits: ${lang}, ${size}`, { lang, seed: person({ active: true }), ...o }, async (p) => {
    await open(p); await wait(700);
    const wide = await p.eval(() => ({ over: document.documentElement.scrollWidth - innerWidth, bad: [...document.querySelectorAll("#app *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 2 && !e.closest("svg, .hero, .sr-only"); }).slice(0, 5).map((e) => e.id || e.className) }));
    assert.ok(wide.over <= 0, `page scrolls sideways by ${wide.over}: ${wide.bad}`);
    assert.deepEqual(wide.bad, []);
  });
}

await test("first start shows the sign-in screen, wrong password is explained", {}, async (p) => {
  await p.until(() => document.querySelector("#signInForm") && !document.querySelector("#signInForm").hidden && document.querySelector("#splash").hidden, 15000);
  await set(p, "#signInForm [name=email]", "test@example.com"); await set(p, "#signInForm [name=password]", "wrong-pass-1");
  await p.click("#signInForm button[type=submit]");
  await p.until(() => /don't match/.test(document.querySelector("#signInForm .error").textContent));
});

await test("log, edit, repeat, delete and undo a shift", { seed: person() }, async (p) => {
  await open(p); const n = (await db(p)).shifts.length;
  await p.click("#addShiftBtn");
  await p.until(() => document.querySelector("#shiftDialog").open);
  assert.equal(await p.eval(() => document.querySelectorAll("#shiftQuick .chip").length), 2, "usual shifts offered");
  await wait(600); await p.click("#shiftQuick .chip");
  await set(p, "#shiftForm [name=start]", "00:00"); await set(p, "#shiftForm [name=end]", "07:07"); await set(p, "#shiftForm [name=breakMin]", "0");
  assert.match(await p.text("#lawText"), /30 minutes/);
  await p.click("#lawFix");
  assert.equal(await p.eval(() => document.querySelector("#shiftForm").breakMin.value), "30");
  assert.equal(await p.eval(() => document.querySelector("#lawHint").hidden), true);
  await set(p, "#shiftForm [name=breakMin]", "7"); // any number of minutes must be accepted
  await p.click("#shiftForm button[type=submit]");
  await p.until((n) => JSON.parse(localStorage.getItem("mockdb")).shifts.length === n, 6000, n + 1);
  const s = (await db(p)).shifts.find((x) => x.end_time === "07:07"); assert.equal(s.break_min, 7);
  await wait(700); await p.click(`#shiftList [data-id="${s.id}"]`);
  await p.until(() => document.querySelector("#shiftDialog").open); await wait(600);
  await p.click("#repeatShiftBtn"); await wait(500);
  assert.equal(await p.eval(() => document.querySelector("#shiftDialog").open && document.querySelector("#shiftForm").end.value), "07:07");
  await p.click("#shiftForm [data-close]"); await wait(500);
  assert.equal(await p.eval(() => getComputedStyle(document.querySelector("#shiftDialog")).display), "none", "dialog gone after closing");
  await p.click(`#shiftList [data-id="${s.id}"]`); await wait(600);
  await p.click("#deleteShiftBtn");
  await p.until((n) => JSON.parse(localStorage.getItem("mockdb")).shifts.length === n, 6000, n);
  await wait(450); await p.click("#toastBtn");
  await p.until((n) => JSON.parse(localStorage.getItem("mockdb")).shifts.length === n, 6000, n + 1);
  assert.equal(p.dialogs.length, 0);
});

await test("clock in, take a break, clock out", { seed: person() }, async (p) => {
  await open(p); await wait(500);
  await p.click("#clockBtn");
  await p.until(() => document.querySelector("#clock").classList.contains("on"));
  assert.equal(await p.eval(() => document.querySelector("#clockEarned").hidden), false);
  await wait(1500); await p.click("#breakBtn"); await wait(200);
  assert.match(await p.text("#clockStatus"), /^On break since/);
  // Pretend it all started two hours ago, with a 30-minute break.
  await p.eval(() => { const d = JSON.parse(localStorage.getItem("mockdb")), t = Date.now() - 7200000; d.settings[0].active_start = new Date(t).toISOString().replace("Z", "+00:00"); localStorage.setItem("mockdb", JSON.stringify(d)); const k = Object.keys(localStorage).find((k) => k.includes(".break.")); localStorage.setItem(k, JSON.stringify({ shift: t, since: Date.now() - 1800000, done: 0 })); });
  await p.reload(); await open(p);
  await p.until(() => /30 min break/.test(document.querySelector("#breakSum").textContent));
  await p.click("#clockBtn"); await wait(600);
  assert.equal(await p.eval(() => document.querySelector("#shiftForm").breakMin.value), "30");
  await p.click("#shiftForm button[type=submit]");
  await p.until(() => JSON.parse(localStorage.getItem("mockdb")).settings[0].active_start === null);
  assert.equal(await p.eval(() => Object.keys(localStorage).some((k) => k.includes(".break."))), false);
});

await test("a change made while a sync is running is never undone", { seed: person() }, async (p) => {
  await open(p); await wait(800); const n = (await db(p)).shifts.length;
  await p.eval(() => { // the server answers the next load slowly, with what it had before
    window.mockSlow = 700;
    document.dispatchEvent(new Event("visibilitychange"));
    window.low = 1e9; const n = () => { const k = Object.keys(localStorage).find((k) => k.includes(".cache.")); return JSON.parse(localStorage.getItem(k)).shifts.length; };
    setTimeout(() => {
      document.querySelector("#addShiftBtn").click(); document.querySelector("#shiftForm").requestSubmit();
      const t = setInterval(() => { window.low = Math.min(window.low, n()); }, 10); setTimeout(() => clearInterval(t), 2200);
    }, 200);
  });
  await wait(2600);
  assert.equal(await p.eval(() => window.low), n + 1, "the new shift disappeared for a moment");
  assert.equal((await db(p)).shifts.length, n + 1);
  assert.equal(await p.eval(() => { const k = Object.keys(localStorage).find((k) => k.includes(".cache.")); return JSON.parse(localStorage.getItem(k)).shifts.length; }), n + 1);
});

await test("offline changes wait and are sent later", { seed: person() }, async (p) => {
  await open(p); await wait(500); const n = (await db(p)).shifts.length;
  await p.eval(() => { mock.offline = true; });
  await p.click("#addShiftBtn"); await wait(600); await p.click("#shiftForm button[type=submit]"); await wait(500);
  assert.equal(await p.eval(() => document.querySelector("#syncPill").dataset.state), "offline");
  await p.eval(() => { mock.offline = false; dispatchEvent(new Event("online")); });
  await p.until((n) => JSON.parse(localStorage.getItem("mockdb")).shifts.length === n, 6000, n + 1);
  await p.until(() => document.querySelector("#syncPill").dataset.state === "ok");
});

await test("goal, chart and month changes", { seed: person() }, async (p) => {
  await open(p); await wait(600);
  await p.click("#goalBtn"); await wait(500); await set(p, "#goalForm [name=amount]", "2000"); await p.click("#goalForm button[type=submit]"); await wait(500);
  assert.match(await p.text("#goalText"), /% of your €2,000\.00 goal/);
  const title = await p.text("#monthTitle");
  await p.click("#trendBars .bar:nth-child(3)"); await wait(300);
  assert.notEqual(await p.text("#monthTitle"), title);
  await p.click("#todayBtn"); await wait(300); assert.equal(await p.text("#monthTitle"), title);
  await p.eval(() => document.activeElement.blur());
  await p.key("ArrowLeft", { modifiers: 1 }); assert.equal(await p.text("#monthTitle"), title, "Alt+Left belongs to the browser");
  await p.key("ArrowLeft"); await wait(200); assert.notEqual(await p.text("#monthTitle"), title);
});

await test("dashboard: light and dark, the month's curve, the way to payday, and shifts by job", { seed: person(), width: 1366, height: 900 }, async (p) => {
  await open(p); await wait(900); const bg = () => p.eval(() => getComputedStyle(document.body).backgroundColor + document.documentElement.dataset.theme);
  assert.match(await bg(), /rgb\(0, 0, 0\)dark/); await p.click("[data-theme-switch]"); await wait(500); assert.match(await bg(), /rgb\(243, 243, 243\)light/);
  await p.reload(); await open(p); await wait(700); assert.match(await bg(), /light$/, "the choice is kept"); await p.click("[data-theme-switch]"); await wait(500); assert.match(await bg(), /dark$/); assert.equal(await p.eval(() => document.documentElement.classList.contains("turning")), false);
  assert.ok(await p.eval(() => document.querySelectorAll("#earnPlot path").length >= 2), "the curve is there"); assert.ok((await p.text("#earnSay")).length > 10);
  assert.ok(await p.eval(() => document.querySelectorAll("#npRunway *").length > 1), "the days until payday");
  await p.click("#prevMonth"); await wait(300); // a finished month: on the first days of a month only one job may have shifts yet
  const count = () => p.eval(() => document.querySelectorAll("#shiftList li").length); if (await p.eval(() => !document.querySelector("#shiftMore").hidden)) await p.click("#shiftMore");
  const all = await count(), sums = []; const tabs = await p.eval(() => document.querySelectorAll("#shiftTabs button").length); assert.ok(tabs >= 3, "all jobs, and one for each");
  for (let i = 2; i <= tabs; i++) { await p.click(`#shiftTabs button:nth-child(${i})`); await wait(200); if (await p.eval(() => !document.querySelector("#shiftMore").hidden)) await p.click("#shiftMore"); await wait(100); sums.push(await count()); }
  assert.equal(sums.reduce((a, x) => a + x, 0), all, "every shift belongs to one job");
  // Panels in one row start and end together, once they have slid into place.
  await p.until(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect.getTiming().iterations === Infinity), 8000);
  const rows = await p.eval(() => [...document.querySelectorAll(".row")].map((r) => [...r.children].filter((e) => !e.hidden && e.offsetHeight).map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; })).filter((r) => r.length > 1));
  assert.ok(rows.length); for (const r of rows) for (const [t, b] of r) assert.ok(Math.abs(t - r[0][0]) <= 1 && Math.abs(b - r[0][1]) <= 1, JSON.stringify(r));
});

await test("tax setup: class, bar and limits", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await wait(500); await p.click("#taxBtn"); await wait(900);
  await p.eval(() => { const s = document.querySelectorAll('#taxJobs [data-k="category"]'); s[0].value = "student"; s[1].value = "minijob"; s[1].dispatchEvent(new Event("input", { bubbles: true })); });
  await set(p, '#taxForm [name="amount"]', "3500"); await wait(600);
  const bar = await p.eval(() => { const i = document.querySelector("#taxBar .b-ins"); return { w: i.offsetWidth, bg: getComputedStyle(i).backgroundColor }; });
  assert.ok(bar.w > 5 && !/, 0\)$|transparent/.test(bar.bg), `insurance part of the bar is visible: ${JSON.stringify(bar)}`);
  await p.click("#taxForm [data-close]"); await wait(500);
  assert.equal(await p.eval(() => document.querySelectorAll("#limitList li").length), 2);
  assert.equal(await p.eval(() => { return PaydialApp.store.get("punchcard.tax." + PaydialApp.user()).extraRate; }), "", "the average extra rate is not frozen");
  assert.deepEqual(await p.eval(() => Object.keys(localStorage).filter((k) => /\.tax\.[0-9a-f]/.test(k))), [], "tax details are not readable in the browser's storage");
});

await test("exports: CSV, calendar and timesheet", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await wait(500);
  await p.eval(() => { window.files = []; const C = URL.createObjectURL; URL.createObjectURL = (f) => { f.text().then((t) => files.push([f.name, t])); return C(f); }; window.print = () => { window.printed = document.querySelector("#print").innerText || document.querySelector("#print").textContent; }; });
  await p.click("#settingsBtn"); await wait(700);
  await p.click("#exportCsvBtn"); await wait(200); await p.click("#exportIcsBtn"); await wait(200); await p.click("#printSheetBtn"); await wait(700);
  const { files, printed } = await p.eval(() => ({ files: window.files, printed: window.printed }));
  assert.match(files[0][1], /"Datum";"Job"/);
  assert.match(files[1][1], /^BEGIN:VCALENDAR\r\nVERSION:2\.0/); assert.match(files[1][1], /SUMMARY:Zahltag: Warehouse/);
  assert.ok(files[1][1].split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75));
  assert.equal((files[1][1].match(/BEGIN:VEVENT/g) || []).length, (files[1][1].match(/UID:/g) || []).length);
  assert.match(printed, /Stundenzettel/); assert.match(printed, /Stunden gesamt/);
});

await test("nothing is left in English in the German app", { seed: person({ active: true }), lang: "de" }, async (p) => {
  await open(p); await wait(700);
  await p.eval(() => { document.querySelector("#taxBtn").click(); }); await wait(700);
  await p.eval(() => { const s = document.querySelectorAll('#taxJobs [data-k="category"]'); s[0].value = "student"; s[1].value = "minijob"; s[1].dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#taxDialog").close(); }); await wait(400);
  const left = await p.eval(() => {
    const words = /\b(the|your|you|and|of|with|from|this|month|week|hours|shift|break|goal|clock|since|earned|save|for|today|tomorrow|gross|pay)\b/i, out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const e = n.parentElement; if (e.closest('[translate="no"], script, style, noscript, #notConfigured') || !words.test(n.data)) continue; out.push(n.data.trim().slice(0, 400)); }
    document.querySelectorAll("[aria-label], [title], [placeholder]").forEach((e) => ["aria-label", "title", "placeholder"].forEach((a) => { const v = e.getAttribute(a); if (v && words.test(v) && !e.closest('[translate="no"]')) out.push(`${a}: ${v}`); }));
    return out;
  });
  assert.deepEqual(left, []);
});

await test("signing out mid-sync leaves nothing behind", { seed: person() }, async (p) => {
  await open(p); await wait(500);
  await p.eval(() => { document.dispatchEvent(new Event("visibilitychange")); document.querySelector("#topSignOutBtn").click(); });
  await p.until(() => !document.querySelector("#signInForm").hidden); await wait(800);
  assert.deepEqual(await p.eval(() => Object.keys(localStorage).filter((k) => /\.(cache|outbox|tax|goal|break)\./.test(k))), []);
});

await test("reduced motion: everything works with no movement", { seed: person({ active: true }), calm: true, dark: true }, async (p) => {
  await open(p); await wait(300); await p.click("#nextMonth"); await p.click("#prevMonth");
  await p.click("#addShiftBtn"); await wait(150); await p.click("#shiftForm [data-close]"); await wait(100);
  assert.equal(await p.eval(() => getComputedStyle(document.querySelector("#shiftDialog")).display), "none");
  assert.equal(await p.eval(() => document.querySelector(".burst, .ripple")), null);
});

await test("phone app: reminders, back button and sharing a file", { seed: person({ active: true }), query: "?app=1" }, async (p) => {
  await open(p); await wait(500);
  assert.ok(await p.eval(() => mockNotes.length) >= 1);
  await p.click("#settingsBtn"); await wait(600);
  assert.equal(await p.eval(() => document.querySelector("#printSheetBtn").hidden), true);
  await p.click("#exportCsvBtn"); await wait(200);
  assert.equal(await p.eval(() => mockLog.filter((x) => /^share /.test(x)).length), 1);
  await p.eval(() => mockAppEvent("backButton")); await wait(100);
  assert.equal(await p.eval(() => document.querySelector("#settingsDialog").open), false);
});

await test("the real page opens with no connection at all", { path: "/" }, async (p) => {
  await p.until(() => document.querySelector("#signInForm")?.hidden === false, 15000);
  await p.eval(() => navigator.serviceWorker.ready.then(() => true));
  await p.until(() => !!navigator.serviceWorker.controller);
  b.down(true);
  try {
    await p.reload();
    await p.until(() => document.querySelector("#signInForm") && !document.querySelector("#signInForm").hidden && document.querySelector("#splash").hidden);
    assert.equal(await p.eval(() => getComputedStyle(document.querySelector(".splash")).position), "fixed", "styles loaded");
    assert.ok(await p.eval(async () => (await fetch("api/v1/de/2026.json")).ok), "tax rates available");
  } finally { b.down(false); }
});

const ask = async (p, q) => { const n = await p.eval(() => document.querySelectorAll("#askLog .msg.me").length); await set(p, "#askBox", q); await p.click("#askSend"); await p.until((n) => document.querySelectorAll("#askLog .msg.me").length > n && !document.querySelector("#askForm.busy"), 8000, n); return p.text("#askLog .msg:last-child"); };

for (const lang of ["en", "de"]) await test(`the demo opens without an account and saves nothing: ${lang}`, { path: "/", query: "?demo", lang }, async (p) => {
  await open(p); await wait(900);
  assert.ok(await p.eval(() => document.querySelectorAll("#paydayList li").length) >= 2);
  if (lang === "de") assert.ok(!/\btax\b|insurance/.test(await p.text("#paydayList")), "English in the paydays list");
  if (await p.eval(() => !document.querySelector("#shiftMore").hidden)) await p.click("#shiftMore");
  const n = await p.eval(() => document.querySelectorAll("#shiftList li").length);
  await p.click("#addShiftBtn"); await wait(600); await set(p, "#shiftForm [name=start]", "00:10"); await set(p, "#shiftForm [name=end]", "02:10"); await p.click("#shiftForm button[type=submit]");
  await p.until((n) => document.querySelectorAll("#shiftList li").length === n, 6000, n + 1);
  assert.deepEqual(await p.eval(() => Object.keys(localStorage).filter((k) => !["seeded", "paydial.lang"].includes(k))), []);
  await p.click(".demo-banner a");
  await p.until(() => !location.search && document.querySelector("#signInForm")?.hidden === false, 15000);
});

for (const [lang, size] of [["en", 390], ["de", 320], ["de", 1280]]) await test(`front page: calculator, figures and fit: ${lang}, ${size}`, { path: "/", lang, width: size, height: 800 }, async (p) => {
  await p.until(() => document.querySelector("#landFigures")?.hidden === false && !document.querySelector("#landCalc").hidden, 15000);
  assert.ok(await p.eval(() => document.documentElement.scrollWidth <= innerWidth), "scrolls sideways");
  assert.ok(await p.eval(() => { const w = document.querySelector(".fig-wrap"); return w.scrollWidth <= w.clientWidth + 1; }), "the figures table is cut off");
  assert.ok(await p.eval(() => document.querySelector(".lock-top").getBoundingClientRect().left === 0), "the header fills the width");
  assert.equal(await p.eval(() => document.querySelectorAll("#figBody tr").length), 7);
  await set(p, "#lcPay", "20"); await set(p, "#lcHours", "40");
  const net = Number((await p.text("#lcNet")).replace(/\D/g, "")); assert.ok(net > 2200 && net < 2500, String(net));
  assert.match(await p.text("#lcTitle"), lang === "de" ? /netto/ : /take home/);
});

await test("assistant: checked answers have a source and date, unknown ones aren't guessed", { seed: person(), lang: "en" }, async (p) => {
  await open(p); await wait(900); await p.click(".dock [data-ask]"); await wait(600);
  await p.until(() => document.querySelectorAll("#askTries .chip").length >= 5);
  for (const [q, want] of [["how long is my break?", /30 minutes.*Checked on.*§ 4 ArbZG/s], ["What is the minimum wage?", /€1\d\.\d\d an hour/], ["when do I get paid next?", /From your data/], ["how many hours did I work this week", /this week|you've worked/i], ["who won the football match yesterday", /rather not guess/], ["<img src=x onerror=alert(1)>", /rather not guess/]])
    assert.match(await ask(p, q), want, q);
  assert.equal(await p.eval(() => document.querySelectorAll("#askLog img").length), 0);
  assert.ok(await p.eval(() => [...document.querySelectorAll("#askLog a")].every((a) => a.href.startsWith("https://"))));
  assert.ok(!/\{/.test(await p.text("#askLog")), "unfilled placeholder");
});

await test("assistant: every topic is found by its own question, in both languages", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await p.click(".dock [data-ask]"); await wait(500);
  const qs = await p.eval(async () => (await (await fetch("../api/v1/rules/de.json")).json()).topics.flatMap((t) => [[t.de.q, t.sources[0].url], [t.en.q, t.sources[0].url]]));
  for (const [q, url] of qs.filter((_, i) => i % 5 === 0)) { // all of them, and more, are in match.test.mjs
    await ask(p, q); assert.ok(await p.eval((u) => !!document.querySelector(`#askLog .msg:last-child a[href="${u}"]`), url), `wrong answer to: ${q}`); }
});

await test("assistant: AI only after consent, never with your own numbers", { seed: person(), query: "?ai=1" }, async (p) => {
  await open(p); await wait(900); await p.click(".dock [data-ask]"); await wait(500);
  await ask(p, "how many hours did I work this week"); await ask(p, "zebra regulations in Bremen");
  assert.equal(await p.eval(() => mockLog.filter((x) => /^ask /.test(x)).length), 0, "nothing sent before consent");
  await p.click("#askLog .msg:last-child .btn"); await p.until(() => document.querySelector("#askLog .msg-badge.ai"));
  const sent = await p.eval(() => mockLog.find((x) => /^ask /.test(x))); assert.match(sent, /zebra/); assert.ok(!/worked/.test(sent), "own numbers were sent");
  // Personal details, distress and withdrawing.
  const asked = () => p.eval(() => mockLog.filter((x) => /^ask /.test(x)));
  assert.match(await ask(p, "zebra, my IBAN is DE89 3704 0044 0532 0130 00"), /taken out.*exactly as it will be sent/s); assert.equal((await asked()).length, 1, "sent without asking");
  await p.click("#askLog .msg:last-child .btn"); await p.until(() => mockLog.filter((x) => /^ask /.test(x)).length === 2); assert.ok(!/3704/.test((await asked())[1]), "a bank account was sent"); await p.until(() => !document.querySelector("#askForm.busy"));
  assert.match(await ask(p, "I want to die"), /0800 111 0 111/); assert.equal((await asked()).length, 2);
  await p.eval(() => [...document.querySelectorAll("#askFoot button")].find((b) => /Withdraw/.test(b.textContent)).click()); await wait(200);
  assert.match(await ask(p, "zebra again"), /Anthropic in the USA/); assert.equal((await asked()).length, 2, "sent after the consent was withdrawn"); await p.click("#askLog .msg:last-child .btn"); await p.until(() => mockLog.filter((x) => /^ask /.test(x)).length === 3); await p.until(() => !document.querySelector("#askForm.busy"));
  await p.eval(() => { mock.ai = "unsourced"; }); assert.match(await ask(p, "zebra two"), /don't rely on it/);
  await p.eval(() => { mock.ai = "cut"; }); assert.match(await ask(p, "zebra three"), /incomplete/);
  await p.eval(() => { mock.ai = "limit"; }); assert.match(await ask(p, "zebra four"), /used all of today/);
});

const fillClient = async (p) => { for (const [k, v] of Object.entries({ org: "Studio GmbH", vat: "DE123456789", service: "Beratung", email: "a@studio.example", street: "Weg 1", zip: "10115", city: "Berlin", from: "2020-01-01", m_name: "Alex Muster", m_street: "Weg 2", m_zip: "10117", m_city: "Berlin", m_taxNo: "12/345/67890" })) await set(p, `#invBody [name=${k}]`, v); await p.click("#invBody form [type=submit]"); };
const press = (p, re) => p.until((r) => { const e = [...document.querySelectorAll("#invBody .btn")].find((x) => new RegExp(r).test(x.textContent) && !x.disabled); if (e) e.click(); return !!e; }, 6000, re);
await test("invoices: shifts become an invoice, once, and it joins the paydays", { seed: person(), width: 1280, height: 900 }, async (p) => {
  await open(p); await p.until(() => !document.querySelector("#invoices").hidden); await wait(700);
  const jobs = await p.text("#paydayList"); assert.match(jobs, /Warehouse/);
  await p.click("#invoices .btn"); await wait(500); assert.match(await p.text("#invBody"), /self-employed work only/);
  await p.click("#invBody form [type=submit]"); assert.ok(await p.eval(() => !!document.querySelector("#invBody form")), "an empty form must not be saved");
  await fillClient(p); await p.until(() => document.querySelector(".inv-paper"));
  assert.ok(!/Warehouse/.test(await p.text("#paydayList")), "a self-employed job must leave the wages");
  const sheet = await p.eval(() => { const rows = [...document.querySelectorAll(".inv-paper tbody .num")].map((e) => Number(e.textContent.replace(/[^\d,]/g, "").replace(",", "."))), sum = document.querySelector(".inv-paper .sum .num").textContent; return { n: rows.length, sum: Math.round(rows.reduce((a, x) => a + x, 0) * 100), shown: Number(sum.replace(/[^\d]/g, "")), text: document.querySelector(".inv-paper").textContent }; });
  assert.ok(sheet.n > 20); assert.equal(sheet.sum, sheet.shown);
  for (const need of ["Alex Muster", "12/345/67890", "Studio GmbH", "DE123456789", "Rechnungsdatum", "Leistungszeitraum", "Beratung", "§ 19 UStG"]) assert.ok(sheet.text.includes(need), "missing on the invoice: " + need);
  await p.click(".inv-pick input"); await wait(100); assert.equal(await p.eval(() => document.querySelectorAll(".inv-paper tbody tr").length), sheet.n - 1);
  await press(p, "without Mollie"); await p.until(() => document.querySelector("#invTitle").textContent.endsWith("-001"));
  assert.match(await p.text("#paydayList"), /Invoice RE-\d{4}-001/); assert.match(await p.text(".inv-open"), /1 shift not billed yet/);
  await press(p, "Cancel invoice"); await p.until(() => document.querySelector("#invTitle").textContent.endsWith("-002")); assert.match(await p.text(".inv-paper"), /Stornorechnung[\s\S]*Storno zu/);
  assert.ok(!/Invoice RE/.test(await p.text("#paydayList"))); assert.match(await p.text(".inv-open"), new RegExp(sheet.n + " shifts not billed"));
  await p.reload(); await open(p); await p.until(() => document.querySelectorAll(".inv-row").length === 2);
});
await test("invoices: Mollie sends once even if the answer is lost, and reports the payment", { seed: person(), query: "?inv=1", width: 1280, height: 900 }, async (p) => {
  await open(p); await p.until(() => mockLog.some((x) => /"status"/.test(x))); await wait(600);
  await p.click("#invoices .btn"); await wait(500); await fillClient(p); await p.until(() => document.querySelector(".inv-paper"));
  assert.ok(!/with Mollie/.test(await p.text("#invBody")), "not connected yet");
  await p.eval(() => { history.replaceState(null, "", "?inv=1&code=c1&state=pdl-abc"); }); await p.reload(); await open(p);
  await p.until(() => /Connected to Mollie, test mode/.test(document.querySelector("#invoices").textContent)); assert.ok(!/code=|state=/.test(await p.eval(() => location.href)), "the code stays in the address");
  assert.match(await p.eval(() => mockLog.find((x) => /finish/.test(x))), /pdl-abc/);
  await p.eval(() => { mock.inv = "refuse"; }); await p.click(".inv-open .btn"); await press(p, "Send with"); await p.until(() => /didn't accept/.test(document.querySelector("#invBody .error").textContent));
  await p.eval(() => { mock.inv = "down"; }); await press(p, "Send with"); await p.until(() => /nothing is sent twice/.test(document.querySelector("#invBody .error").textContent));
  await p.eval(() => { mock.inv = ""; document.querySelector("#invDialog").close(); }); await wait(500); await p.click(".inv-open .btn"); await press(p, "Send again"); await p.until(() => document.querySelector("#invTitle").textContent === "M-1");
  assert.equal(await p.eval(() => JSON.parse(localStorage.getItem("mockmollie")).list.length), 1, "sent twice");
  assert.match(await p.text(".inv-open"), /All billed/); assert.match(await p.text("#paydayList"), /Invoice M-1/);
  await p.eval(() => { const d = JSON.parse(localStorage.getItem("mockmollie")); d.list[0].status = "paid"; d.list[0].paidAt = "2026-12-23"; localStorage.setItem("mockmollie", JSON.stringify(d)); document.dispatchEvent(new Event("visibilitychange")); });
  await p.until(() => document.querySelector(".inv-state.paid")); await p.until(() => !/Invoice M-1/.test(document.querySelector("#paydayList").textContent));
});

// The first project website with the earlier name (about/, kept as it is), and the one that matches the app (verdiento/).
const SITES = [["/about/", "Paydial", 10], ["/verdiento/about/", "Verdiento", 13]];
for (const [path, name] of SITES) for (const [lang, width] of [["en", 1280], ["de", 390], ["de", 320]]) await test(`${name} website: opens, fits, one language: ${lang}, ${width}`, { path, lang, width, height: 800 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  assert.ok(await p.eval(() => document.documentElement.scrollWidth <= innerWidth), "scrolls sideways");
  assert.equal(await p.eval(() => innerWidth), width, "something is wider than the screen");
  await p.until(() => [...document.images].every((i) => i.complete && i.naturalWidth), 8000);
  // Texts that change as you use the page are checked on their own.
  assert.ok(await p.eval((n) => document.title.startsWith(n) && !document.body.innerText.includes(n === "Verdiento" ? "Paydial" : "Verdiento"), name), "mixed names");
  if (lang === "de") assert.match(await p.eval(() => ["h-problem", "laneSay", "dDay", "dHours"].map((i) => document.getElementById(i).textContent).join("|")), /^Dieselben 1\.000.€ brutto\..*\|[^|]*(Gerät|übertragen)[^|]*\|Nach Tag \d+\|netto für \d+ Stunden$/);
  if (lang === "de") assert.deepEqual(await p.eval(() => [...document.querySelectorAll("[data-de]:not(#h-problem, #laneSay)")].filter((e) => e.textContent !== e.dataset.de).length + [...document.querySelectorAll("main h1, main h2, main h3, main p, main li, main dt:not(#name dt), main dd, main summary, .foot a")].filter((e) => !e.children.length && e.textContent.trim() && !e.dataset.de && !e.matches("#mOut, #sizes dd")).length), 0, "English left over");
  if (width < 700) assert.ok(await p.eval(() => document.querySelector("#ways").getBoundingClientRect().bottom <= document.querySelector(".pane.on").getBoundingClientRect().top), "choices come before their details");
  if (lang === "de") assert.match(await p.eval(() => document.querySelector("#mOut").textContent + "|" + document.querySelector("#sizes dd").dataset.n + "|" + document.querySelector("#sizes").textContent), /^1 % sind 47\.000 Menschen\|4\.70\|.*Mio\..*Beschäftigte/s);
  if (lang === "de") assert.match((await p.text("#stage")).replace(/\n\s*/g, ""), /Werkstudentenjob[\d.]+.€Zahltag 15\. \S+Minijob[\d.]+.€Zahltag 1\. \S+Beispielmonat/);
  const [one, two, both] = await p.eval(() => [...document.querySelectorAll("#stage b")].map((e) => Number(e.textContent.replace(/\D/g, "")))); assert.ok(one > 0 && two > 0 && Math.abs(one + two - both) <= 1, "the cards don't add up");
  // The amounts on the page must be what the calculator gives.
  const year = await p.text("#ruleYear"); assert.equal(year, String(Math.min(2027, new Date().getFullYear())), "year of the rules");
  const nets = await p.eval(async (y) => { const r = await (await fetch(`/api/v1/de/${y}.json`)).json(), o = { state: "BE", age: 25, children: 0, gross: 1000 }; return [["student", 1], ["employee", 1], ["employee", 6]].map(([category, taxClass]) => Math.round(GermanPayroll.calculate({ ...o, category, taxClass }, r).monthly.net)); }, year);
  assert.deepEqual(await p.eval(() => [...document.querySelectorAll("#same b")].map((e) => Number(e.dataset.v))), nets);
});

for (const [path, name, count] of SITES) for (const [lang, width, height] of [["en", 1920, 1080], ["de", 1280, 720], ["de", 1024, 768]]) await test(`${name} website: presentation: ${lang}, ${width}`, { path, lang, width, height }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  await p.eval(() => { document.documentElement.requestFullscreen = null; }); await p.click("#present");
  for (let i = 1; i <= count; i++) {
    await p.until((t) => document.querySelector("#count").textContent === t, 4000, `${i} / ${count}`); await wait(150); await p.until(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === "running" && document.querySelector(".here").contains(a.effect.target)), 6000); // once the slide has come to rest
    assert.ok(await p.eval(() => { const r = document.querySelector(".here .in").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && [...document.querySelectorAll(".here .in *")].every((e) => { const b = e.getBoundingClientRect(); return e.closest("#phone, .wire, .token") || (b.left >= -1 && b.right <= innerWidth + 1); }); }), `slide ${i} is cut off`);
    assert.equal(await p.eval(() => [...document.querySelectorAll(".scene")].filter((s) => getComputedStyle(s).visibility === "visible").length), 1);
    await p.key("PageDown");
  }
  assert.equal(await p.text("#count"), `${count} / ${count}`); await p.key("Home"); assert.equal(await p.text("#count"), `1 / ${count}`);
  await p.key("Escape"); assert.equal(await p.eval(() => document.body.classList.contains("present") || !document.querySelector("#deck").hidden), false);
});

await test("project website: the controls work", { path: "/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  const num = async (s) => Number((await p.text(s)).replace(/\D/g, ""));
  await p.eval(() => document.querySelectorAll("#dial .day")[1].dispatchEvent(new MouseEvent("click", { bubbles: true }))); await wait(600); // day 2 was free
  assert.equal(await p.text("#dHours"), "net for 85 hours"); const more = await num("#dNet");
  await p.eval(() => { for (let i = 0; i < 2; i++) document.querySelectorAll("#dial .day")[1].dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await wait(600);
  assert.equal(await p.text("#dHours"), "net for 79 hours"); assert.ok(await num("#dNet") < more);
  await set(p, "#gRange", "2000"); await wait(600); assert.match(await p.text("#h-problem"), /€2,000/); const two = await num("#same b"); assert.ok(two > 1500 && two < 2000, String(two));
  const off = await p.eval(() => [...document.querySelectorAll("#same b")].map((b, k) => Number(b.textContent.replace(/\D/g, "")) + Number(document.querySelectorAll("#same .loss span")[k].textContent.replace(/\D/g, "")))); assert.deepEqual(off, [2000, 2000, 2000], "net and what is taken off make the gross");
  await p.click("#keys button:nth-child(4)"); await wait(900); assert.deepEqual(await p.eval(() => [...document.querySelectorAll(".cover")].map((e) => getComputedStyle(e).visibility)), ["hidden", "hidden", "hidden", "visible", "hidden"]);
  await set(p, "#mRange", "2"); assert.equal(await p.text("#mOut"), "2% is 94,000 people");
  assert.ok(await p.eval(() => document.querySelector("#ways").getBoundingClientRect().top <= document.querySelector(".pane.on").getBoundingClientRect().top + 60)); await p.click("#ways li:nth-child(3) button"); await wait(600);
  assert.deepEqual(await p.eval(() => [...document.querySelectorAll(".pane")].map((e) => getComputedStyle(e).visibility)), ["hidden", "hidden", "visible"]);
  assert.equal(await p.eval(() => [...document.querySelectorAll("main a[target=_blank]")].filter((a) => !/noopener/.test(a.rel) || !a.href.startsWith("https://")).length), 0);
  await p.click("#lane [data-go='']"); assert.match(await p.text("#laneSay"), /stays on the device/);
  await p.click("#still"); assert.ok(await p.eval(() => document.body.classList.contains("still")));
});

await test("project website: the live app shows itself, and the clicker still works after using it", { path: "/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  await p.eval(() => document.querySelector("#product").scrollIntoView({ behavior: "instant" })); await p.until(() => document.querySelector("#phone iframe.on"), 15000);
  assert.equal(await p.eval(() => document.querySelector("iframe").contentDocument.querySelectorAll(".demo-banner").length), 0);
  const y = await p.eval(() => scrollY); await p.click("[data-step='2']");
  await p.until(() => /30 minutes/.test(document.querySelector("iframe").contentDocument.querySelector("#askLog .msg:last-child")?.textContent), 9000);
  assert.ok(Math.abs(await p.eval(() => scrollY) - y) < 400, "the page jumped");
  await p.eval(() => { document.documentElement.requestFullscreen = null; }); await p.click("#present"); const n = await p.text("#count");
  await p.eval(() => { const d = document.querySelector("iframe").contentDocument; d.querySelector("#askBox").dispatchEvent(new d.defaultView.KeyboardEvent("keydown", { key: "PageDown", bubbles: true })); });
  assert.notEqual(await p.text("#count"), n);
});

await test("project website: scrolling leads through the app, and it can be used", { path: "/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  const at = async (f) => { await p.eval((f) => { const e = document.querySelector("#product"); scrollTo({ top: e.offsetTop + (e.offsetHeight - innerHeight) * f, behavior: "instant" }); }, f); await wait(300); return p.eval(() => document.querySelector("#steps [aria-current]").dataset.step + Math.round(document.querySelector(".tour").getBoundingClientRect().top)); };
  assert.deepEqual([await at(.1), await at(.5), await at(.9), await at(.2)], ["00", "10", "20", "00"]);
  await p.until(() => document.querySelector("#phone iframe.on"), 15000); await p.click("#shield");
  assert.equal(await p.eval(() => { const r = document.querySelector("#phone").getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).tagName; }), "IFRAME");
  for (const id of ["problem", "month", "market", "rules", "trust", "business", "status", "try"]) { await p.eval((i) => document.getElementById(i).scrollIntoView({ behavior: "instant" }), id); await wait(1500); assert.ok(await p.eval((i) => { const h = document.querySelector("#" + i + " h2"), r = h.getBoundingClientRect(); return r.top >= 72 && [...h.querySelectorAll(".w > span")].every((s) => Math.abs(s.getBoundingClientRect().top - s.parentElement.getBoundingClientRect().top) < 12); }, id), "headline of " + id + " is hidden"); }
});

await test("Verdiento website: name, overview, questions and the app under its new name", { path: "/verdiento/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  const see = async (id) => { await p.eval((i) => document.getElementById(i).scrollIntoView({ behavior: "instant" }), id); await wait(2300); };
  await see("name"); await p.until(() => { const [a, , o] = [...document.querySelectorAll("#fuse span")].map((e) => e.getBoundingClientRect()); return Math.abs(o.left - a.right) < 6; }, 6000); // the two words have become one name
  await see("inside"); assert.match(await p.text("#lNow"), /^€350$/); assert.match(await p.text("#lMax"), /^of €6\d\d$/); assert.equal(await p.text("#tHours"), "55 hours"); assert.equal(await p.text("#tBoth"), await p.eval(() => document.querySelectorAll("#stage b")[2].textContent));
  await see("product"); await p.until(() => document.querySelector("#phone iframe.on"), 15000); await p.eval(() => document.querySelector("[data-step='2']").click()); // without scrolling, which would pick its own step
  await p.until(() => /30 minutes/.test(document.querySelector("iframe").contentDocument.querySelector("#askLog .msg:last-child")?.textContent), 9000);
  assert.match(await p.eval(() => document.querySelector("iframe").contentDocument.body.innerText), /Verdiento/); assert.ok(!/Paydial|Wannetto/.test(await p.eval(() => document.querySelector("iframe").contentDocument.body.innerText)), "the old name shows in the phone");
  await p.click("#faq details:nth-child(3) summary"); await wait(700); assert.deepEqual(await p.eval(() => [...document.querySelectorAll("#faq details")].map((d) => d.open)), [false, false, true, false, false]);
});

for (const [lang, width, height] of [["en", 1280, 800], ["de", 390, 844], ["de", 320, 640]]) await test(`Verdiento website chat: answers, calculates and guides (${lang}, ${width} px)`, { path: "/verdiento/about/", lang, width, height, calm: true }, async (p) => {
  const de = lang === "de", ask = async (q) => { await p.eval((q) => { document.querySelector(".chat-form input").value = q; document.querySelector(".chat-send").click(); }, q); await wait(350); return p.eval(() => [...document.querySelectorAll(".chat-log .me")].pop().innerText); };
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  const at = () => p.eval(() => { const r = document.querySelector("#chat").getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
  const lastShown = () => p.eval(() => { const l = document.querySelector(".chat-log").getBoundingClientRect(), m = [...document.querySelectorAll(".chat-log .me .chat-text")].pop().getBoundingClientRect(); return m.top >= l.top - 1 && m.top + 24 <= l.bottom; });
  await p.until(() => document.querySelector(".chat-fab"), 15000); await p.click(".chat-fab"); await wait(300); assert.ok(await at(), "the chat doesn't fit"); // its button comes after the figures
  assert.match(await ask(de ? "Sind meine Daten sicher?" : "is my data safe"), de ? /eigenen Konto/ : /own account/); assert.ok(await lastShown(), "answer out of view");
  // The same amount as the app's own calculator.
  const net = await p.eval(async () => { const r = await (await fetch("../../api/v1/de/2026.json")).json(), y = new Date().getFullYear() > 2026 ? await (await fetch("../../api/v1/de/2027.json")).json() : r; return Math.round(GermanPayroll.calculate({ state: "BE", age: 25, children: 0, gross: 1200, category: "student", taxClass: 1 }, y).monthly.net); });
  const sum = await ask(de ? "Was bleibt von 1.200 € brutto?" : "how much is left of €1,200 gross?"); assert.equal(sum.replace(/[.,]/g, "").includes(String(net)), true, sum);
  assert.match(await ask(de ? "Wie lang muss meine Pause sein?" : "how long is my break?"), /ArbZG/);
  assert.match(await ask(de ? "Wie wird das Wetter morgen?" : "best pizza in Berlin"), de ? /keine geprüfte Antwort/ : /don't have a checked answer/);
  assert.match(await ask(de ? "Bist du ein Mensch?" : "are you a real person?"), de ? /kein Mensch/ : /not a person/);
  await ask("<img src=x onerror=alert(1)>"); assert.equal(await p.eval(() => document.querySelectorAll(".chat-log img").length), 0);
  await ask(de ? "Rundgang" : "show me around");
  for (let k = 1; k <= 6; k++) { await wait(300); assert.ok(await lastShown(), "stop " + k + " out of view"); assert.ok(await at(), "stop " + k); if (k < 6) await p.click(".chat-chips button"); }
  assert.equal(await p.eval(() => { const r = document.querySelector("#try").getBoundingClientRect(); return r.top < innerHeight / 2 && r.bottom > 0; }), true, "the tour didn't reach the end");
  await p.eval(() => document.querySelector(".chat-x").click()); await wait(200); assert.equal(await p.eval(() => document.querySelector("#chat").hidden && document.activeElement.className), "chat-fab");
  await p.eval(() => document.querySelector("#present").click()); await wait(400); assert.equal(await p.eval(() => getComputedStyle(document.querySelector(".chat-fab")).display), "none");
});

await test("Verdiento website chat: the AI answers only after a yes", { path: "/verdiento/about/", width: 390, height: 844, calm: true }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  assert.equal(await p.eval(() => document.querySelector("script[data-ai]").dataset.ai.replace(/^https:\/\/xhzirajhrmmambdspqvp\.supabase\.co\/functions\/v1\/site-chat$/, "")), "");
  // A stand-in for the server: window.reply decides what it says, window.sent keeps what it was asked.
  await p.eval(() => { document.querySelector("script[data-ai]").dataset.ai = "https://chat.test/ai"; window.sent = []; const real = window.fetch;
    window.fetch = async (u, o) => { if (!String(u).startsWith("https://chat.test/")) return real(u, o); window.sent.push(JSON.parse(o.body)); if (window.reply === "down") throw new TypeError("Failed to fetch"); if (window.reply === "limit") return new Response('{"error":"visitor_limit"}', { status: 429 });
      const lines = [{ search: 1 }, { t: "This is a **test** " }, { t: "answer <img src=x>." }]; if (window.reply !== "cut") lines.push({ end: "ok", sources: window.reply === "bare" ? [] : [{ url: "https://www.bmas.de/x", name: "BMAS" }, { url: "javascript:alert(1)", name: "bad" }] }); return new Response(lines.map((l) => JSON.stringify(l)).join("\n") + "\n"); }; });
  const last = () => p.eval(() => [...document.querySelectorAll(".chat-log .me")].pop().innerText), sent = () => p.eval(() => window.sent);
  const ask = async (q) => { await p.eval((q) => { document.querySelector(".chat-form input").value = q; document.querySelector(".chat-send").click(); }, q); await wait(400); return last(); };
  const chip = async (text) => { await p.eval((t) => [...document.querySelectorAll(".chat-chips button")].find((b) => b.innerText === t).click(), text); await wait(400); return last(); };
  await p.click(".chat-fab"); await wait(300);
  assert.match(await ask("Can I work as a waiter in a museum?"), /Anthropic in the USA/); assert.equal((await sent()).length, 0, "sent before the yes");
  assert.match(await chip("No, don't send"), /nothing was sent/); assert.equal((await sent()).length, 0);
  await ask("Can I work as a waiter in a museum?"); const a = await chip("Yes, ask the AI");
  assert.match(a, /This is a test answer <img src=x>\./); assert.match(a, /AI answer, can contain mistakes\. Source: BMAS/); assert.ok(!/bad/.test(a)); assert.equal(await p.eval(() => document.querySelectorAll(".chat-log img").length), 0);
  assert.ok(await p.eval(() => { const l = document.querySelector(".chat-log").getBoundingClientRect(), m = [...document.querySelectorAll(".chat-log .me")].pop().getBoundingClientRect(); return m.top >= l.top - 1 && m.bottom <= l.bottom + 1; }), "the AI's answer is out of view");
  assert.deepEqual(await sent(), [{ lang: "en", messages: [{ role: "user", content: "Can I work as a waiter in a museum?" }] }]);
  // Personal details are taken out, and the exact text is shown before it goes anywhere.
  const secret = "My name is Alex Miller, can I work as a waiter in a museum? alex@example.org";
  assert.match(await ask(secret), /taken out an? .*(name|email).*exactly as it will be sent/s); assert.equal((await sent()).length, 1, "sent without asking"); assert.ok(!/Miller|example/.test(await p.eval(() => [...document.querySelectorAll(".chat-log q")].pop().textContent)));
  await chip("No, don't send"); assert.equal((await sent()).length, 1); await ask(secret); await chip("Send it like this"); assert.equal((await sent()).length, 2); assert.ok(!/Miller|example\.org/.test(JSON.stringify(await sent())), "a name was sent");
  // Someone in distress gets people to talk to, and nothing is sent.
  assert.match(await ask("I don't want to live anymore"), /0800 111 0 111[\s\S]*112/); assert.equal((await sent()).length, 2);
  // Consent can be withdrawn, and the chat cleared.
  await p.eval(() => [...document.querySelectorAll(".chat-foot button")].find((b) => /Withdraw/.test(b.textContent)).click()); await wait(300); assert.match(await last(), /consent is withdrawn/);
  assert.match(await ask("Can I work as a waiter in a museum?"), /Anthropic in the USA/); assert.equal((await sent()).length, 2, "sent after the consent was withdrawn"); await chip("Yes, ask the AI"); assert.equal((await sent())[2].messages.length, 1, "old messages were sent along");
  await p.eval(() => [...document.querySelectorAll(".chat-foot button")].find((b) => /Clear/.test(b.textContent)).click()); await wait(300); assert.equal(await p.eval(() => document.querySelectorAll(".chat-log .you").length), 0);
  // A written answer still comes first, free and without the AI; more only on request. A calculated amount is never passed on.
  assert.match(await ask("how long is my break?"), /ArbZG/); await ask("€1,234 gross"); assert.equal((await sent()).length, 3); await ask("how long is my break?"); await chip("Ask the AI about this");
  const all = await sent(); assert.equal(all.length, 4); assert.ok(!/1,?234/.test(JSON.stringify(all))); assert.ok(all[3].messages.length <= 9 && all[3].messages.every((m, i) => m.role === (i % 2 ? "assistant" : "user")));
  for (const [reply, want] of [["bare", /without an official source/], ["cut", /cut short/], ["limit", /all your AI questions for today/], ["down", /can't be reached/]]) { await p.eval((r) => { window.reply = r; }, reply); assert.match(await ask("Can I work as a waiter in a museum?"), want); }
  assert.ok(await p.eval(() => document.documentElement.scrollWidth <= innerWidth));
});

await test("the earlier address of the website leads to the new one", { path: "/wannetto/about/" }, async (p) => { await p.until(() => location.pathname === "/verdiento/about/", 8000); });

await test("project website: an older saved app in the phone can't take the page away", { path: "/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000);
  await p.eval(() => document.querySelector("#product").scrollIntoView({ behavior: "instant" })); await p.until(() => document.querySelector("#phone iframe.on"), 15000);
  await p.eval(() => { const w = document.querySelector("iframe").contentWindow; w.eval("try { window.top.location = '/legal.html' } catch {}"); }).catch(() => {}); await wait(800);
  assert.equal(await p.eval(() => location.pathname), "/about/");
});

await test("project website: nothing moves for people who ask for less motion", { path: "/about/", calm: true, width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000); await wait(400);
  assert.equal(await p.text("#dDay"), "After day 31"); assert.equal(await p.eval(() => document.getAnimations().filter((a) => a.playState === "running").length), 0);
});

// A finger on the screen: from one point to another in small steps, let go at the end (or kept down).
const drag = async (p, x, y, dx, dy, { steps = 12, pause = 16, hold = false } = {}) => {
  await p.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= steps; i++) { await p.call("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * i / steps, y: y + dy * i / steps }] }); await wait(pause); }
  if (!hold) await p.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};

await test("phone: a sheet follows the finger, comes back when let go early, and closes when pulled down", { seed: person(), dark: true }, async (p) => {
  await open(p); await p.eval(() => document.querySelector("#addShiftBtn").click()); await wait(700);
  const at = () => p.eval(() => { const d = document.querySelector("#shiftDialog"), r = d.getBoundingClientRect(); return { open: d.open, top: Math.round(r.top), h: innerHeight }; }), rest = await at();
  assert.ok(rest.open && await p.eval(() => getComputedStyle(document.querySelector("#shiftDialog .grab")).display) === "block");
  await drag(p, 190, rest.top + 12, 0, 70, { hold: true }); assert.ok(Math.abs((await at()).top - rest.top - 70) < 4, "the sheet isn't under the finger"); await wait(200);
  await p.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await wait(700); assert.deepEqual(await at(), rest, "it came back");
  await drag(p, 120, rest.top + 44, 0, 200); await wait(700); assert.equal((await at()).open, false, "pulling the title down closes it");
  assert.equal(await p.eval(() => document.querySelector("#shiftDialog").style.transform), "");
  await p.eval(() => document.querySelector("#settingsBtn").click()); await wait(700); const y = await p.eval(() => scrollY); // a long sheet scrolls inside, the page behind stays
  await drag(p, 190, 600, 0, -300); await wait(500); assert.ok(await p.eval(() => document.querySelector("#settingsDialog").open && document.querySelector("#settingsDialog").scrollTop > 50)); assert.equal(await p.eval(() => scrollY), y);
});

await test("phone: the month ring turns with the finger and changes the month", { seed: person(), dark: true }, async (p) => {
  await open(p); await p.eval(() => document.querySelector("#dial").scrollIntoView({ block: "center", behavior: "instant" })); await wait(900);
  const title = () => p.text("#monthTitle"), now = await title(), at = await p.eval(() => { const r = document.querySelector("#dial").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }), turned = () => p.eval(() => document.querySelector("#dialDays").style.transform);
  await drag(p, at[0], at[1], -45, 0, { hold: true }); assert.match(await turned(), /rotate\(-4\.\d+deg\)/); await p.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await wait(500); assert.equal(await title(), now); assert.equal(await turned(), "");
  await drag(p, at[0], at[1], 110, 0); await wait(800); const before = await title(); assert.notEqual(before, now); assert.equal(await turned(), "");
  await drag(p, at[0], at[1], -110, 0); await wait(800); assert.equal(await title(), now);
  await drag(p, at[0], at[1], 5, -160); await wait(500); assert.equal(await title(), now, "scrolling must not change the month");
});

for (const [width, height] of [[320, 640], [844, 390], [820, 1180]]) await test(`project website: the menu on small screens (${width} px)`, { path: "/verdiento/about/", width, height }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000); await wait(400);
  const open = () => p.eval(() => document.body.classList.contains("menu")), shown = () => p.eval(() => [...document.querySelectorAll("#nav a")].filter((a) => { const r = a.getBoundingClientRect(); return getComputedStyle(a).visibility === "visible" && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }).length);
  assert.equal(await shown(), 0, "closed: the links can't be reached"); await p.click("#menu"); await wait(1100); assert.equal(await shown(), 6, "all sections fit"); assert.ok(await p.eval(() => document.querySelector("main").inert && document.activeElement.closest("#nav")));
  await p.key("Escape"); await wait(700); assert.equal(await open(), false); assert.equal(await p.eval(() => document.activeElement.id), "menu"); assert.equal(await p.eval(() => document.querySelector("main").inert), false);
  await p.click("#menu"); await wait(1100); await p.click("#nav a[href='#trust']"); assert.equal(await open(), false); await p.until(() => Math.abs(document.querySelector("#trust").getBoundingClientRect().top) < innerHeight * .4, 5000);
  if (width === 320) { await p.eval(() => { document.documentElement.requestFullscreen = null; }); await p.click("#menu"); await wait(1100); await p.click("#nav [data-present]"); await wait(500); assert.match(await p.text("#count"), /\/ 13$/); await p.click("#leave"); await wait(300); assert.equal(await p.eval(() => document.activeElement.id), "menu"); }
  assert.ok(await p.eval(() => document.documentElement.scrollWidth <= innerWidth));
});

await test("project website: only what is on the screen moves, and nothing is wider than the screen", { path: "/verdiento/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => document.querySelectorAll("#figs tbody tr").length === 5, 15000); await wait(1500);
  const moving = () => p.eval(() => { const l = (d) => d.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.effect.target.closest(".scene, .run-line, #app")).filter(Boolean).map((e) => e.id || "run-line"), f = document.querySelector("#phone iframe"); return [...new Set([...l(document), ...(f && f.contentDocument ? l(f.contentDocument) : [])])]; });
  assert.deepEqual(await moving(), ["start"]);
  for (const id of ["name", "inside", "rules", "faq"]) { await p.eval((i) => document.getElementById(i).scrollIntoView({ block: "start", behavior: "instant" }), id); await wait(900); const far = await p.eval((l) => l.filter((i) => { const r = (document.getElementById(i === "app" ? "product" : i) || document.querySelector(".run-line")).getBoundingClientRect(); return r.top > innerHeight * 1.3 || r.bottom < -innerHeight * .3; }), await moving()); assert.deepEqual(far, [], `moving out of sight at ${id}`); }
  await p.eval(() => document.getElementById("name").scrollIntoView({ block: "start", behavior: "instant" })); await wait(2600);
  assert.ok(await p.eval(() => document.documentElement.scrollWidth <= innerWidth), "the name makes the page too wide");
  const [ve, o] = await p.eval(() => [".ve", ".o"].map((s) => { const r = document.querySelector("#fuse " + s).getBoundingClientRect(); return s === ".o" ? r.left : r.right; })); assert.ok(Math.abs(ve - o) < 2, "the two words don't meet");
});

await test("the app still refuses to run inside a frame, apart from the demo on the project page", { path: "/about/", width: 1280, height: 900 }, async (p) => {
  await p.until(() => location.pathname === "/about/" && document.readyState === "complete", 15000);
  const text = (at, src) => p.eval(async (at, src) => { history.replaceState(null, "", at); const f = document.createElement("iframe"); f.src = src; let last = ""; f.sandbox = "allow-scripts allow-same-origin"; document.body.append(f); for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 100)); last = f.contentDocument?.body?.textContent.trim() || ""; if (/^Open Verdiento directly/.test(last)) break; } f.remove(); return last.slice(0, 40); }, at, src);
  assert.match(await text("/about/", "/index.html"), /^Open Verdiento directly/); // the real app, even on the project page
  assert.match(await text("/elsewhere/", "/index.html?demo"), /^Open Verdiento directly/); // the demo, on any other page
});

/* ---------- money: spending, statements, payslips, reports ---------- */
const tap = (p, text, box = "#moneyDialog") => p.eval((t, s) => { const x = [...document.querySelectorAll(s + " button")].find((e) => e.textContent.trim() === t); if (!x) throw new Error("No button " + t + " in: " + document.querySelector(s).innerText.slice(0, 300)); x.click(); }, text, box);
const give = (p, sel, name, data) => p.eval((s, n, d) => { const i = document.querySelector(s), l = new DataTransfer(); l.items.add(new File([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], n)); i.files = l.files; i.dispatchEvent(new Event("change", { bubbles: true })); }, sel, name, Buffer.from(data).toString("base64"));
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, german = (s) => s.split("-").reverse().join(".");
const moneyReady = (p) => p.until(() => document.querySelector("#spend .left") && /\d/.test(document.querySelector("#spend .left")?.textContent), 15000);
// Everything the browser keeps for this site, as text: nothing private may be readable in it.
const kept = (p) => p.eval(async () => {
  let all = JSON.stringify(Object.entries(localStorage).filter(([k]) => k !== "mockdb"));
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((r, x) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = x; });
    for (const s of db.objectStoreNames) await new Promise((r) => { const q = db.transaction(s).objectStore(s).openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return r(); const show = (v) => v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? new TextDecoder("latin1").decode(v) : v instanceof CryptoKey ? `KEY extractable=${v.extractable}` : v && typeof v === "object" ? Object.entries(v).map(([k, x]) => k + ":" + show(x)).join() : String(v); all += "\n" + JSON.stringify(c.key) + show(c.value); c.continue(); }; });
    db.close();
  }
  return all;
});

await test("money: spending is added, sorted into a category, corrected and undone; the rest follows", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await moneyReady(p); await wait(500);
  const left = () => p.eval(() => Number(document.querySelector("#spend .left").textContent.replace(/[^\d,−-]/g, "").replace("−", "-").replace(",", "."))), before = await left();
  await set(p, "#spend [name=amount]", "abc"); await p.click("#spend .spend-quick .btn"); assert.match(await p.text("#spend .error"), /Betrag/);
  await set(p, "#spend [name=amount]", "12,50"); await set(p, "#spend [name=name]", "REWE Markt"); await p.click("#spend .spend-quick .btn");
  await p.until(() => document.querySelectorAll("#spend .spend-list li").length === 1); assert.match(await p.text("#spend .spend-list"), /REWE Markt.*Lebensmittel.*−12,50/);
  assert.ok(Math.abs(before - (await left()) - 12.5) < .02, "the rest falls by what was spent"); assert.match(await p.text("#cats"), /Lebensmittel/);
  await p.click("#spend .spend-list button"); await wait(500); await set(p, "#moneyDialog [name=cat]", "out"); await tap(p, "Speichern"); await wait(500); assert.match(await p.text("#spend .spend-list"), /Essen gehen/);
  await set(p, "#spend [name=amount]", "3"); await set(p, "#spend [name=name]", "rewe markt"); await p.click("#spend .spend-quick .btn"); await p.until(() => document.querySelectorAll("#spend .spend-list li").length === 2); assert.equal(await p.eval(() => document.querySelector("#cats .cat-list").children.length), 1, "the correction is remembered");
  await tap(p, "Budget", "#spend"); await wait(400); await set(p, "#moneyDialog [name=amount]", "15"); await tap(p, "Speichern"); await p.until(() => /Budget aufgebraucht/.test(document.querySelector("#noticeBtn").hidden ? "" : "Budget aufgebraucht") && document.querySelector("#noticeBtn b").textContent !== "");
  await wait(500); await p.click("#noticeBtn"); await wait(500); assert.match(await p.text("#moneyBody"), /Budget aufgebraucht/); await p.click("#moneyClose"); await wait(500); assert.equal(await p.text("#noticeBtn b"), "", "read notices are no longer counted");
  await p.reload(); await open(p); await moneyReady(p); await p.until(() => document.querySelectorAll("#spend .spend-list li").length === 2);
  const all = await kept(p); assert.ok(!/REWE/i.test(all), "spending is readable in the browser's storage"); assert.match(all, /KEY extractable=false/);
});

await test("money: a bank statement finds the pay and the monthly bills, and counts nothing twice", { seed: person(), lang: "de", width: 1280, height: 900 }, async (p) => {
  await open(p); await moneyReady(p); await wait(400);
  const pays = await p.eval((f, t) => PaydialApp.pays(f, t), ago(60), ago(4)), pay = pays.filter((x) => x.payday > ago(50))[0]; assert.ok(pay, "a payday in the last weeks");
  await set(p, "#spend [name=amount]", "23,45"); await set(p, "#spend [name=name]", "Wocheneinkauf"); await p.click("#spend .spend-quick .btn"); await wait(400);
  const de2 = (n) => n.toFixed(2).replace(".", ","), rows = [[ago(0), "EDEKA Nord", "Kartenzahlung", "-23,45"], [pay.payday, pay.name + " GmbH", "Lohn", de2(pay.net)], ...[3, 33, 64].map((d) => [ago(d), "Hausverwaltung Berg", "Miete DE12500105170648489890", "-410,00"]), [ago(5), "Bahn", "Fahrkarte; <img src=x onerror=alert(1)>", "-19,90"]];
  const csv = "Buchungstag;Auftraggeber/Empfänger;Verwendungszweck;Betrag;Währung\r\n" + rows.map((r) => [german(r[0]), ...r.slice(1), "EUR"].map((c) => `"${c}"`).join(";")).join("\r\n") + "\r\n";
  await tap(p, "Kontoauszug einlesen", "#spend"); await wait(400); await give(p, "#moneyDialog input[type=file]", "auszug.pdf", "%PDF-1.4 x"); await p.until(() => /CSV, CAMT oder MT940/.test(document.querySelector("#moneyDialog .error")?.textContent));
  await give(p, "#moneyDialog input[type=file]", "umsaetze.csv", csv); await p.until(() => /6 neue Buchungen/.test(document.querySelector("#moneyBody")?.textContent)); assert.equal(await p.eval(() => document.querySelectorAll("#moneyBody img").length), 0);
  await tap(p, "Übernehmen"); await p.until(() => /Übernommen/.test(document.querySelector("#moneyTitle")?.textContent)); const done = await p.text("#moneyBody");
  assert.match(done, /wie berechnet/); assert.match(done, /Kommt jeden Monat wieder.*Hausverwaltung Berg/s); assert.match(done, /1 hatten Sie schon von Hand/);
  await tap(p, "Fertig"); await wait(500);
  await tap(p, "Kontoauszug einlesen", "#spend"); await wait(400); await give(p, "#moneyDialog input[type=file]", "umsaetze.csv", csv); await p.until(() => /0 neue Buchungen/.test(document.querySelector("#moneyBody")?.textContent)); await tap(p, "Fertig"); await wait(400);
  await tap(p, "Feste Zahlungen", "#spend"); await wait(400); assert.match(await p.text("#moneyBody"), /Hausverwaltung Berg.*410,00/); await p.click("#moneyClose"); await wait(400);
  await tap(p, "Alle 6 Buchungen", "#spend"); await wait(400); assert.match(await p.text("#moneyBody"), /Wocheneinkauf/); assert.ok(!/0648489/.test(await p.text("#moneyBody")), "account numbers are shortened");
  await p.click("#moneyClose"); await wait(400); await p.click("#noticeBtn"); await wait(400); if (pay.payday >= ago(14)) assert.match(await p.text("#moneyBody"), /ist da/);
});

const better = person(); better.mockdb.shifts.forEach((x) => { if (x.job_id === better.mockdb.jobs[0].id) x.rate = 68; }); // enough for wage tax, so every deduction applies
await test("payslip: a PDF made by a browser is read, compared, explained, and its settings taken over", { seed: better, lang: "de", width: 1280, height: 900 }, async (p) => {
  await open(p); await moneyReady(p); await wait(400);
  // The employer: tax class 1, church tax, 2.45 % extra rate. In the app: no church tax.
  const { month, gross, want } = await p.eval(async (from, to) => {
    const pay = (await PaydialApp.pays(from, to)).filter((x) => x.name === "Warehouse").pop(), input = { ...PaydialApp.payInput(pay.jobId, pay.gross), church: true, healthAdditionalRate: .0245 };
    return { month: pay.end.slice(0, 7), gross: pay.gross, want: GermanPayroll.calculate(input, await PaydialApp.rates(pay.year)).monthly };
  }, ago(75), ago(1));
  const n = (x) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2 }).format(x), [y, m] = month.split("-");
  const other = await b.page({ path: "/robots.txt" }); await wait(500);
  await other.eval((html) => { document.documentElement.innerHTML = html; }, `<body style="font:14px Arial"><h1>Entgeltabrechnung</h1><p>Abrechnungsmonat ${m}/${y}</p><p>Warehouse GmbH</p><p>Steuerklasse 1</p><table>${[["Gesamtbrutto", gross], ["Lohnsteuer", want.wageTax], ["Kirchensteuer", want.church], ["Krankenversicherung", want.health], ["Pflegeversicherung", want.care], ["Rentenversicherung", want.pension], ["Arbeitslosenversicherung", want.unemployment], ["Nettoverdienst", want.net], ["Auszahlungsbetrag", want.net]].map(([a, v]) => `<tr><td width=300>${a}</td><td align=right width=120>${n(v)}</td></tr>`).join("")}</table></body>`);
  const pdf = Buffer.from((await other.call("Page.printToPDF", {})).data, "base64"); await other.close(); assert.ok(pdf.length > 2000);
  await give(p, "#slips input[type=file]", "abrechnung.pdf", pdf); await p.until(() => document.querySelector("#moneyDialog form"), 10000);
  assert.match(await p.text("#moneyBody"), /die Summe geht auf/); assert.equal(await p.eval(() => document.querySelector("#moneyDialog [name=gross]").value), gross.toFixed(2).replace(".", ",")); assert.equal(await p.eval(() => document.querySelector("#moneyDialog [name=job]").selectedOptions[0].text), "Warehouse"); assert.equal(await p.eval(() => document.querySelector("#moneyDialog [name=month]").value), month);
  await tap(p, "Prüfen"); await p.until(() => document.querySelector(".rep-verdict")); const rep = await p.text("#moneyBody");
  assert.match(rep, /weichen ab|weicht ab/); assert.match(rep, /Kirchensteuer: laut Abrechnung ja, laut Ihren Einstellungen nein/); assert.match(rep, /2,45.%/); assert.match(rep, /jeder Unterschied bei den Abzügen erklärt/); assert.match(rep, /§ 39b EStG/);
  await p.eval(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; }); await tap(p, "Frage ans Lohnbüro kopieren"); await wait(200); assert.match(await p.eval(() => window.copied), /^Guten Tag,[\s\S]*Kirchensteuer: abgezogen/);
  await tap(p, "In meine Einstellungen übernehmen"); await p.until(() => document.querySelector(".rep-verdict.good"), 8000); assert.match(await p.text(".rep-verdict"), /stimmt mit Verdiento überein/);
  await p.eval(() => { window.print = () => { window.printed = document.querySelector("#print").innerText || document.querySelector("#print").textContent; }; }); await tap(p, "Drucken oder als PDF sichern"); await p.until(() => window.printed); assert.match(await p.eval(() => window.printed), /Prüfung der Gehaltsabrechnung/);
  await p.until(() => /stimmt überein/.test(document.querySelector("#slips")?.textContent));
  await give(p, "#slips input[type=file]", "foto.pdf", "kein PDF"); await p.until(() => /kein PDF/.test(document.querySelector("#moneyDialog .error")?.textContent)); await p.click("#moneyClose");
});

await test("payslip from a temp agency: what the gross is made of, time account, tax-free bonus, full contributions explained", { seed: person(), lang: "de", width: 390, height: 844 }, async (p) => {
  await open(p); await moneyReady(p); await wait(400);
  const x = await p.eval(async (from, to) => {
    const pay = (await PaydialApp.pays(from, to)).filter((x) => x.name === "Warehouse").pop(), s = pay.shifts.reduce((a, b) => [a[0] + b.hours, a[1] + b.pay], [0, 0]), rate = Math.round(s[1] / s[0] * 100) / 100, hours = Math.round(s[0] * 100) / 100;
    const taxFree = Math.round(6 * Math.round(rate * 25) ) / 100, gross = Math.round((hours * rate + 80 * rate - 3 * rate + taxFree) * 100) / 100;
    return { month: pay.end.slice(0, 7), rate, hours, taxFree, gross, want: GermanPayroll.calculate({ ...PaydialApp.payInput(pay.jobId, gross), taxFree, fullContributions: true }, await PaydialApp.rates(pay.year)).monthly };
  }, ago(75), ago(1));
  const made = tempSlip({ firm: "Warehouse Personal", month: x.month, lines: [["Normalstunden", x.hours, x.rate], ["Urlaubstunden", 80, x.rate], ["AZK-Depotaufbau", -3, x.rate], ["Nachtzuschlag 25 %", 6, Math.round(x.rate * 25) / 100]], free: x.taxFree, off: { wageTax: x.want.wageTax, health: x.want.health, pension: x.want.pension, unemployment: x.want.unemployment, care: x.want.care }, account: [1.5, 3, 0, 4.5] });
  assert.ok(made.gross > 640 && made.gross < 1950, "in the midijob range: " + made.gross);
  await give(p, "#slips input[type=file]", "abrechnung.pdf", Buffer.from(made.pdf)); await p.until(() => document.querySelector("#moneyDialog form"), 10000); assert.match(await p.text("#moneyBody"), /die Summe geht auf[\s\S]*Auch die Zeilen/);
  const val = (n) => p.eval((k) => document.querySelector(`#moneyDialog [name=${k}]`).value, n), comma = (v) => v.toFixed(2).replace(".", ","); assert.equal(await val("taxed"), comma(made.taxed)); assert.equal(await val("worked"), comma(Math.round(x.hours * x.rate * 100) / 100));
  await tap(p, "Prüfen"); await p.until(() => document.querySelector(".rep-verdict")); const rep = await p.text("#moneyBody");
  for (const need of [/vollen Versicherungsbeiträge statt der ermäßigten/, /Lohn für gearbeitete Stunden/, /Woraus das Brutto besteht/, /80 Stunden zu/, /3 Stunden haben Sie gearbeitet, sie werden aber erst später bezahlt/, /steuer- und beitragsfrei/, /Auf dem Konto liegen 4,5 Stunden/, /§\s20 Abs\. 2a SGB IV/, /§\s26 SGB IV/, /jeder Unterschied bei den Abzügen erklärt/]) assert.match(rep, need);
  assert.ok(!/In meine Einstellungen übernehmen/.test(rep), "full contributions aren't taken over just like that");
  assert.deepEqual(await p.eval(() => [document.querySelector("#moneyDialog"), ...document.querySelectorAll(".rep-table")].filter((d) => d.scrollWidth > d.clientWidth + 1).map((d) => d.textContent.slice(0, 60))), [], "wider than the phone");
  await p.eval(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; }); await tap(p, "Frage ans Lohnbüro kopieren"); await wait(200); const q = await p.eval(() => window.copied); assert.match(q, /Übergangsbereich/); assert.ok(!/Rentenversicherung: abgezogen/.test(q));
  await p.eval(() => [...document.querySelectorAll("#moneyBody button")].find((b) => /Mein Lohn liegt regelmäßig über 2\.000/.test(b.textContent)).click()); await p.until(() => document.querySelector(".rep-verdict.good"), 8000); assert.match(await p.text(".rep-verdict"), /stimmt mit Verdiento überein/);
});

await test("money: the month's report shows income, deductions, spending and bills, and goes back month by month", { path: "/", query: "?demo", lang: "en" }, async (p) => {
  await open(p); await moneyReady(p); await wait(600); await tap(p, "Month's report", "#spend"); await p.until(() => document.querySelector(".rep")); await wait(400); const r = await p.text(".rep");
  for (const need of ["Month's report", "Income", "Taxes and insurance in detail", "Pension insurance", "Spending by category", "Home", "Regular payments", "Payslips checked"]) assert.ok(r.includes(need), "missing: " + need);
  assert.ok(await p.eval(() => { const d = document.querySelector("#moneyDialog"); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), "wider than the phone");
  await p.eval(() => document.querySelector(".rep-nav button").click()); await wait(500); assert.notEqual(await p.text(".rep-head"), r.slice(0, (await p.text(".rep-head")).length)); assert.equal(await p.eval(() => document.querySelectorAll(".rep-nav button")[1].disabled), false);
  await p.click("#moneyClose"); await wait(400); await p.eval(() => [...document.querySelectorAll("#slips .inv-row")].find((x) => /differs/.test(x.textContent)).click()); await p.until(() => document.querySelector(".rep-verdict.bad")); assert.match(await p.text(".rep"), /less gross than your shifts/);
  assert.equal(await p.eval(async () => (await indexedDB.databases()).length + Object.keys(localStorage).filter((k) => /money|tax\./.test(k)).length), 0, "the demo saves nothing");
});

await test("money: an extra password locks it, a wrong one doesn't open it, and signing out keeps it closed", { seed: person(), lang: "en" }, async (p) => {
  await open(p); await moneyReady(p); await set(p, "#spend [name=amount]", "5"); await set(p, "#spend [name=name]", "Bakery"); await p.click("#spend .spend-quick .btn"); await wait(400);
  await tap(p, "Protection", "#spend"); await wait(400); await set(p, "#moneyDialog [name=a]", "short"); await set(p, "#moneyDialog [name=b]", "short"); await tap(p, "Turn the password on"); await wait(200); assert.match(await p.text("#moneyDialog .error"), /10 characters/);
  await set(p, "#moneyDialog [name=a]", "Only-for-tests-1"); await set(p, "#moneyDialog [name=b]", "Only-for-tests-1"); await tap(p, "Turn the password on"); await p.until(() => /Your own password is on/.test(document.querySelector("#moneyBody")?.textContent), 15000);
  await tap(p, "Lock now"); await p.until(() => document.querySelector("#spend [name=pass]")); assert.ok(!/Bakery/.test(await p.text("#app"))); assert.equal(await p.eval(() => document.querySelector("#slips").hidden && document.querySelector("#cats").hidden && document.querySelector("#noticeBtn").hidden), true);
  await p.reload(); await open(p); await p.until(() => document.querySelector("#spend [name=pass]"), 8000);
  await set(p, "#spend [name=pass]", "wrong-password"); await tap(p, "Open", "#spend"); await p.until(() => /isn't right/.test(document.querySelector("#spend .error")?.textContent), 15000);
  for (let i = 0; i < 2; i++) { await tap(p, "Open", "#spend"); await p.until(() => { const e = document.querySelector("#spend .error"); return !document.querySelector("#spend .primary[type=submit]").disabled && /isn't right/.test(e?.textContent); }, 15000); await wait(100); } await tap(p, "Open", "#spend"); await p.until(() => /Too many tries/.test(document.querySelector("#spend .error")?.textContent), 3000); await p.eval(() => PaydialApp.store.set("punchcard.money.tries", { n: 3, until: 0 }));
  await set(p, "#spend [name=pass]", "Only-for-tests-1"); await tap(p, "Open", "#spend"); await p.until(() => /Bakery/.test(document.querySelector("#spend")?.textContent), 15000);
});

await test("tax details and invoices saved by an earlier version move into the encrypted store", { lang: "en", seed: { ...person(), ["punchcard.tax." + person().mocksession.user.id]: { german: true, church: true, state: "BY", children: 2, extraRate: "", jobs: {} } } }, async (p) => {
  await open(p); await moneyReady(p); await wait(500); const id = person().mocksession.user.id;
  assert.equal(await p.eval((i) => PaydialApp.store.get("punchcard.tax." + i).children, id), 2);
  await p.until((i) => localStorage.getItem("punchcard.tax." + i) === null, 6000, id); assert.ok(!/"church":true/.test(await kept(p)), "church membership is readable");
  await p.reload(); await open(p); assert.equal(await p.eval((i) => PaydialApp.store.get("punchcard.tax." + i).state, id), "BY");
});

await test("money: hidden amounts are blurred, signing out removes tax details only, deleting the account removes everything", { lang: "en", seed: { ...person(), ["punchcard.tax." + person().mocksession.user.id]: { german: true, church: true, state: "BY", jobs: {} } } }, async (p) => {
  const id = person().mocksession.user.id, inside = () => p.eval(async () => { let n = 0; for (const { name } of await indexedDB.databases()) { const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); }); for (const s of db.objectStoreNames) n += await new Promise((r) => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => r(q.result); }); db.close(); } return n; });
  await open(p); await moneyReady(p); await set(p, "#spend [name=amount]", "5"); await set(p, "#spend [name=name]", "Bakery"); await p.click("#spend .spend-quick .btn"); await wait(400);
  await p.click("#hideAmountsBtn"); await wait(200); for (const s of ["#spend .left", "#spend .spend-list .amount", "#cats .amount"]) assert.match(await p.eval((s) => getComputedStyle(document.querySelector(s)).filter, s), /blur/, s); await p.click("#hideAmountsBtn");
  const start = () => p.until(() => document.querySelector("#signInForm").offsetWidth > 0 && document.querySelector("#app").hidden, 10000);
  await p.eval(() => document.querySelector("#signOutBtn").click()); await start(); assert.ok(!/Bakery/.test(await p.eval(() => document.body.textContent))); assert.ok(await p.eval(() => document.querySelector("#noticeBtn").hidden)); await wait(500);
  await set(p, "#signInForm [name=email]", "test@example.com"); await set(p, "#signInForm [name=password]", "Test-only-1"); await p.click("#signInForm button[type=submit]"); await open(p); await p.until(() => /Bakery/.test(document.querySelector("#spend")?.textContent), 10000);
  assert.notEqual(await p.eval((i) => (PaydialApp.store.get("punchcard.tax." + i) || {}).church, id), true, "tax details stayed after signing out"); assert.ok((await inside()) > 0);
  await wait(500); await p.click("#settingsBtn"); await wait(700); await set(p, "#settingsForm [name=curPass]", "Test-only-1"); await p.eval(() => document.querySelector("#deleteAccountBtn").click()); await start(); await wait(500);
  assert.equal(await inside(), 0, "something of a deleted account is left on the device");
});

/* ---------- payments as they happen, planning, backup ---------- */
const cash = async (p, amount) => { await tap(p, "Kontostand eintragen", "#spend"); await wait(400); await set(p, "#moneyDialog [name=amount]", amount); await tap(p, "Speichern"); await p.until(() => /Auf dem Konto/.test(document.querySelector("#spend .acc-line")?.textContent)); };
const pay = (p, x) => p.eval((y) => PaydialMoney.take(y).then((i) => i && { cat: i.cat, of: !!i.of, name: i.name }), x), onAccount = (p) => p.eval(() => document.querySelector("#spend .acc-line .link").textContent);

await test("payments: each one is noted once, says what is left, and a refund goes back to its purchase", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await moneyReady(p); await cash(p, "500"); assert.match(await onAccount(p), /Auf dem Konto 500,00/);
  assert.deepEqual(await pay(p, { cents: -3990, name: "Zalando", via: "wallet", ref: "a1" }), { cat: "shop", of: false, name: "Zalando" }); await p.until(() => /460,10/.test(document.querySelector("#spend .acc-line")?.textContent));
  assert.match(await p.text(".push"), /39,90.*bei Zalando.*Noch etwa 460,10.*auf dem Konto/s);
  assert.equal(await pay(p, { cents: -3990, name: "ZALANDO SE", via: "notice", ref: "b1" }), null, "the bank tells the same payment again"); assert.equal(await pay(p, { cents: -3990, name: "Zalando", via: "wallet", ref: "a1" }), null, "the same message twice");
  assert.deepEqual(await pay(p, { cents: 3990, name: "Zalando", via: "notice", refund: true, ref: "b2" }), { cat: "refund", of: true, name: "Zalando" }); await p.until(() => /500,00/.test(document.querySelector("#spend .acc-line")?.textContent)); assert.equal(await p.eval(() => document.querySelector("#cats").textContent.includes("Einkäufe")), false, "nothing was spent in the end: " + (await p.text("#cats")));
  assert.match(await p.text(".push"), /zurück von Zalando.*Zum Einkauf vom/s); await wait(700); await p.click(".push-x"); await wait(400); await p.click("#noticeBtn"); await wait(400); assert.match(await p.text("#moneyBody"), /zurück von Zalando.*bei Zalando/s); await p.click("#moneyClose");
  await p.reload(); await open(p); await p.until(() => /500,00/.test(document.querySelector("#spend .acc-line")?.textContent), 10000); assert.ok(!/zalando/i.test(await kept(p)), "payments are readable in the browser's storage");
});

await test("payments: on a locked screen there are no names or amounts unless switched on", { seed: person(), lang: "en" }, async (p) => {
  await open(p); await moneyReady(p); await p.eval(() => { window.shown = []; window.Notification = class { constructor(t, o) { shown.push([t, o.body]); } static permission = "granted"; static requestPermission = async () => "granted"; }; Object.defineProperty(navigator, "serviceWorker", { value: { getRegistration: async () => null }, configurable: true }); });
  const tick = (re) => p.eval((r) => [...document.querySelectorAll("#moneyDialog .check")].find((x) => new RegExp(r).test(x.textContent)).querySelector("input").click(), re);
  await p.click("#noticeBtn"); await wait(400); await tick("Also as a notification"); await wait(300); await p.click("#moneyClose"); await pay(p, { cents: -1250, name: "Pharmacy", via: "wallet" }); await wait(300);
  assert.deepEqual(await p.eval(() => shown), [["Verdiento", "A payment was added."]]); await wait(700); await p.click(".push-x"); await wait(400); await p.click("#noticeBtn"); await wait(400); await tick("Show names"); await wait(200); await p.click("#moneyClose");
  await pay(p, { cents: -450, name: "Bakery", via: "wallet" }); await wait(300); const last = await p.eval(() => shown.at(-1)); assert.match(last[0], /4\.50 at Bakery/); assert.match(last[1], /left this month/);
});

await test("payments: a link only fills in, nothing is added without a tap", { seed: person(), lang: "en", query: "#pay=12%2C50%20%E2%82%AC%7CREWE" }, async (p) => {
  await p.until(() => document.querySelector("#moneyDialog")?.open, 12000); assert.match(await p.text("#moneyBody"), /12\.50.*at REWE/s); assert.equal(await p.eval(() => location.hash), ""); assert.equal(await p.eval(() => document.querySelectorAll("#spend .spend-list li").length), 0);
  await tap(p, "Add"); await p.until(() => /REWE/.test(document.querySelector("#spend .spend-list")?.textContent));
});

await test("planning: the forecast finds the tightest day and warns before the money runs out", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await moneyReady(p); assert.match(await p.text("#forecast"), /Mit Ihrem Kontostand/); await cash(p, "120"); await p.until(() => document.querySelector(".fore-plot"));
  await tap(p, "Feste Zahlungen", "#spend"); await wait(300); await tap(p, "Zahlung hinzufügen"); await wait(300); await set(p, "#moneyDialog [name=name]", "Miete"); await set(p, "#moneyDialog [name=amount]", "90000"); await set(p, "#moneyDialog [name=day]", "28"); await tap(p, "Speichern"); await wait(500); await p.click("#moneyClose");
  await p.until(() => /reicht das Geld nicht mehr/.test(document.querySelector("#forecast")?.textContent)); assert.ok(await p.eval(() => document.querySelector(".low").classList.contains("under") && document.querySelectorAll("#forecast .spend-list li").length > 1));
  await p.eval(() => { const x = document.querySelector(".fore-plot"); x.focus(); x.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); }); assert.equal(await p.eval(() => document.querySelector(".fore-tip").hidden), false); assert.match(await p.eval(() => document.querySelector(".fore-plot").getAttribute("aria-valuetext")), /€/);
  assert.ok(await p.eval(() => document.documentElement.scrollWidth <= innerWidth), "wider than the phone");
});

await test("planning: a contract shows until when it can be cancelled and writes the letter", { seed: person(), lang: "de" }, async (p) => {
  await open(p); await moneyReady(p); const end = await p.eval(() => PaydialCalc.addMonths(PaydialMoney.kit.today(), 3)); await p.click("[data-tool=contracts]"); await wait(300); await tap(p, "Vertrag hinzufügen"); await wait(300);
  await set(p, "#moneyDialog [name=name]", "Fitnessstudio"); await set(p, "#moneyDialog [name=amount]", "29,90"); await p.eval(() => { document.querySelector("#moneyDialog [name=cat]").value = "deals"; }); await tap(p, "Speichern"); await p.until(() => document.querySelector("#moneyDialog [name=kind]"));
  await set(p, "#moneyDialog [name=end]", end); await set(p, "#moneyDialog [name=no]", "K-77"); await tap(p, "Speichern"); await p.until(() => /Wann Sie kündigen können/.test(document.querySelector("#moneyBody")?.textContent)); assert.match(await p.text("#moneyBody"), /Im Jahr.*358,80.*Bis zum/s);
  await tap(p, "Kündigung schreiben"); await wait(300); await tap(p, "Brief anzeigen"); await wait(200); assert.match(await p.text("#moneyDialog .error"), /Namen/); await set(p, "#moneyDialog [name=name]", "Uma Beispiel"); await tap(p, "Brief anzeigen"); await p.until(() => document.querySelector(".letter"));
  assert.match(await p.text(".letter"), /Uma Beispiel.*Kündigung: Fitnessstudio, Vertrags- oder Kundennummer K-77.*fristgerecht zum/s); await tap(p, "Ich habe gekündigt"); await p.until(() => /Gekündigt\./.test(document.querySelector("#moneyBody")?.textContent)); await tap(p, "Zurück"); await wait(300); assert.match(await p.text("#moneyBody"), /gekündigt zum/);
});

await test("planning: savings goals and shared bills, with a bank transfer code", { seed: person(), lang: "en" }, async (p) => {
  await open(p); await moneyReady(p); const left = () => p.eval(() => Number(document.querySelector("#spend .left").textContent.replace(/[^\d.−-]/g, "").replace("−", "-"))), before = await left();
  await p.click("[data-tool=goals]"); await wait(300); await tap(p, "New goal"); await wait(300); await set(p, "#moneyDialog [name=name]", "Holiday"); await set(p, "#moneyDialog [name=target]", "300"); await tap(p, "Save"); await p.until(() => document.querySelector("#moneyDialog [name=amount]")); await set(p, "#moneyDialog [name=amount]", "40"); await tap(p, "Put aside"); await p.until(() => /40\.00/.test(document.querySelector("#moneyBody table")?.textContent)); await p.click("#moneyClose"); await wait(400);
  assert.ok(Math.abs(before - (await left()) - 40) < .02, "put aside no longer counts as available"); assert.match(await p.text("[data-tool=goals]"), /Holiday/);
  await p.click("[data-tool=groups]"); await wait(300); await tap(p, "New group"); await wait(300); await set(p, "#moneyDialog [name=name]", "Prague"); await set(p, "#moneyDialog [name=people]", "Lena, Tom"); await tap(p, "Save"); await wait(400); await tap(p, "Add an expense"); await wait(300); await set(p, "#moneyDialog [name=what]", "Dinner"); await set(p, "#moneyDialog [name=amount]", "60"); await tap(p, "Save"); await p.until(() => document.querySelectorAll(".settle li").length === 2); assert.match(await p.text(".settle"), /Lena owes you.*20\.00/s);
  await tap(p, "QR code"); await wait(300); await set(p, "#moneyDialog [name=name]", "Uma Beispiel"); await set(p, "#moneyDialog [name=iban]", "DE89370400440532013001"); await tap(p, "Show the QR code"); await wait(200); assert.match(await p.text("#moneyDialog .error"), /isn't right/); await set(p, "#moneyDialog [name=iban]", "DE89 3704 0044 0532 0130 00"); await tap(p, "Show the QR code"); await p.until(() => document.querySelector("svg.qr path"));
  await tap(p, "Back"); await wait(300); await tap(p, "Paid"); await wait(400); assert.equal(await p.eval(() => document.querySelectorAll(".settle li").length), 1); await p.click("#moneyClose"); await wait(200); assert.match(await p.text("[data-tool=groups]"), /You're owed.*20\.00/s); assert.ok(!/DE8937|Uma/.test(await kept(p)), "the account number is readable in the browser's storage");
});

await test("planning: the tax return counts pay, costs and what was held back; the calculators answer", { seed: better, lang: "de", width: 1280, height: 900 }, async (p) => {
  await open(p); await moneyReady(p); await wait(500); await p.click("[data-tool=tax]"); await p.until(() => document.querySelector(".rep"), 8000); const one = await p.text(".rep"); for (const need of ["Einkommensteuer", "Schon gezahlt", "Werbungskosten", "Zu versteuern", "ELSTER", "keine Steuerberatung"]) assert.ok(one.includes(need), "missing: " + need);
  const paid = () => p.eval(() => Number(document.querySelector(".rep-three dd").textContent.replace(/[^\d,]/g, "").replace(",", "."))), was = await paid(); await p.eval(() => { document.querySelector(".budget-each").open = true; }); await set(p, "#moneyDialog [name=moreGross]", "9000"); await set(p, "#moneyDialog [name=moreTax]", "500"); await set(p, "#moneyDialog [name=km]", "30"); await tap(p, "Neu berechnen"); await p.until((w) => Number(document.querySelector(".rep-three dd").textContent.replace(/[^\d,]/g, "").replace(",", ".")) - w === 500, 5000, was); assert.match(await p.text(".rep"), /von Ihnen ergänzt/);
  await p.click("#moneyClose"); await wait(300); const say = async (title, more) => { await p.click("[data-tool=calc]"); await wait(300); await p.eval((x) => [...document.querySelectorAll("#moneyBody .inv-row")].find((r) => r.textContent.includes(x)).click(), title); await wait(300); for (const [k, v] of Object.entries(more)) await set(p, `#moneyDialog [name=${k}]`, v); await wait(500); const x = await p.text(".calc-out"); await p.click("#moneyClose"); await wait(200); return x; };
  assert.match(await say("Kredit", { sum: "1000", rate: "0", months: "10" }), /100,00.*0,00.*1\.000,00/s); assert.match(await say("Mehrwertsteuer", { sum: "119" }), /100,00.*19,00.*119,00/s); assert.match(await say("leisten", { price: "50" }), /Stunden.*bliebe/s); assert.match(await say("arbeiten", { net: "450" }), /Brutto im Monat/);
});

await test("backup: one encrypted file holds everything and brings it back, a wrong password doesn't open it", { seed: person(), lang: "en" }, async (p) => {
  await open(p); await moneyReady(p); await p.eval(() => { window.files = []; const C = URL.createObjectURL; URL.createObjectURL = (f) => { f.text().then((t) => files.push([f.name, t])); return C(f); }; }); await set(p, "#spend [name=amount]", "5"); await set(p, "#spend [name=name]", "Bakery"); await p.click("#spend .spend-quick .btn"); await wait(400);
  await tap(p, "Protection", "#spend"); await wait(400); assert.match(await p.text("#moneyBody"), /No backup yet/); await tap(p, "Save a backup"); await wait(300); await set(p, "#moneyDialog [name=a]", "Only-for-tests-2"); await set(p, "#moneyDialog [name=b]", "Only-for-tests-2"); await tap(p, "Save the backup"); await p.until(() => window.files.length === 1, 15000); const [name, text] = await p.eval(() => files[0]); assert.match(name, /^verdiento-backup-.*\.json$/); assert.ok(!/Bakery/.test(text)); assert.equal(JSON.parse(text).rounds, 600000);
  await p.click("#spend .spend-list button"); await wait(400); await tap(p, "Delete"); await wait(400); assert.equal(await p.eval(() => document.querySelectorAll("#spend .spend-list li").length), 0);
  const put = async (t, pass) => { await tap(p, "Protection", "#spend"); await wait(400); await give(p, "#moneyDialog input[type=file]", "b.json", t); await p.until(() => document.querySelector("#moneyDialog [name=pass]")); await set(p, "#moneyDialog [name=pass]", pass); await tap(p, "Restore"); };
  await put(text, "wrong-password"); await p.until(() => /isn't right/.test(document.querySelector("#moneyDialog .error")?.textContent), 15000); await p.click("#moneyClose"); await wait(200); await put("{}", "x"); await p.until(() => /isn't a Verdiento backup/.test(document.querySelector("#moneyDialog .error")?.textContent), 15000); await p.click("#moneyClose"); await wait(200);
  await put(text, "Only-for-tests-2"); await p.until(() => /Bakery/.test(document.querySelector("#spend .spend-list")?.textContent), 15000); assert.match(await p.text("[data-tool=safe]"), /\d of \d done/);
});

await test("the money data opens with a fingerprint through the security chip, and the password keeps working", { seed: person(), lang: "en" }, async (p) => {
  await p.call("WebAuthn.enable"); await p.call("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } });
  await open(p); await moneyReady(p); await set(p, "#spend [name=amount]", "5"); await set(p, "#spend [name=name]", "Bakery"); await p.click("#spend .spend-quick .btn"); await wait(300); await tap(p, "Protection", "#spend"); await wait(400);
  await set(p, "#moneyDialog [name=a]", "Only-for-tests-1"); await set(p, "#moneyDialog [name=b]", "Only-for-tests-1"); await tap(p, "Turn the password on"); await p.until(() => document.querySelector("#moneyDialog [name=pass]"), 15000);
  await set(p, "#moneyDialog [name=pass]", "wrong-password"); await tap(p, "Open by fingerprint or face"); await p.until(() => /isn't right/.test([...document.querySelectorAll("#moneyDialog .error")].map((x) => x.textContent).join()), 15000); await set(p, "#moneyDialog [name=pass]", "Only-for-tests-1"); await tap(p, "Open by fingerprint or face"); await p.until(() => [...document.querySelectorAll("#moneyDialog button")].some((x) => /Stop opening/.test(x.textContent)), 15000);
  await p.click("#moneyClose"); await wait(200); await p.reload(); await open(p); await p.until(() => document.querySelector("#spend [name=pass]"), 8000); assert.equal(await p.eval(() => document.querySelector("#plan").hidden), true); await tap(p, "Open with fingerprint, face or PIN", "#spend"); await p.until(() => /Bakery/.test(document.querySelector("#spend")?.textContent), 15000);
  await p.reload(); await open(p); await p.until(() => document.querySelector("#spend [name=pass]"), 8000); await set(p, "#spend [name=pass]", "Only-for-tests-1"); await tap(p, "Open", "#spend"); await p.until(() => /Bakery/.test(document.querySelector("#spend")?.textContent), 15000);
});

await b.stop();
console.log(`${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
