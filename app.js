/* Verdiento — shift, pay and payday tracker synced through Supabase. (Grew out of Punchcard; internal names such as
   PUNCHCARD_CONFIG and the "punchcard." storage keys are kept so existing data and settings carry over.)
 *
 * How saving works:
 *  - Every change shows on screen immediately and goes into an "outbox"
 *    kept in this device's storage.
 *  - The outbox is sent to Supabase in order. With no signal, or while the
 *    login is being renewed, changes wait and are sent later. Nothing is
 *    dropped unless the server rejects the change outright.
 *  - Changes from your other devices arrive live (Supabase Realtime) and
 *    whenever the app comes back to the foreground.
 */
(() => {
  "use strict";

  const CURRENCIES = ["EUR", "USD", "GBP", "INR", "CHF", "PLN", "AUD", "CAD", "NZD", "SGD", "AED"];
  // Language and formats come from i18n.js (German or English, chosen by the user or the device).
  const LOCALE = (window.PaydialI18n && window.PaydialI18n.locale) || undefined;
  const LANG = (window.PaydialI18n && window.PaydialI18n.lang) || "en";
  const PAGE = 1000;           // Supabase returns at most 1000 rows per request
  const LONG_SHIFT_H = 14;     // warn above this many hours
  const cfg = window.PUNCHCARD_CONFIG || {};
  const $ = (s, el = document) => el.querySelector(s);
  // Escape text before it goes into HTML, so nothing stored in a shift can run as code.
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Refuse to run inside another site's frame (stops "clickjacking" tricks).
  // One exception: the demo, which holds only made-up data, on Verdiento's own project page (about/, or the front page of its own website).
  const SHOWCASE = (() => { try { return !!window.PaydialDemo && window.top !== window.self && window.parent === window.top && window.parent.location.origin === location.origin && /(^|\/about)\/(index\.html)?$/.test(window.parent.location.pathname); } catch { return false; } })();
  if (window.top !== window.self && !SHOWCASE) {
    document.body.textContent = "Open Verdiento directly at its own address.";
    try { window.top.location = window.self.location.href; } catch {}
    return;
  }
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const recoveryLink = /type=recovery/.test(location.hash);
  // Running as the Android or iPhone app (built with Capacitor) instead of as the website.
  const CAP = window.Capacitor;
  const IS_APP = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  const plugin = (name) => (IS_APP && CAP.Plugins && CAP.Plugins[name]) || null;
  // Links in emails (confirm the address, reset the password) open the website, which works on any device.
  const SITE_URL = IS_APP ? cfg.siteUrl : location.origin + location.pathname;

  let sb = null;          // Supabase client
  let user = null;        // { id, email }
  let settings = null;    // { name, rate, currency, active_start, active_job_id }
  let shifts = [];        // [{ id, jobId, date, start, end, breakMin, rate, note }]
  let jobs = [];          // [{ id, name, rate, color, archived, sort }]
  let outbox = [];        // changes not yet confirmed by the server
  let channel = null;
  let flushing = false;
  let appOpen = false;
  let recovering = recoveryLink;
  let authed = false;     // true once the server has confirmed the login this run
  let view = startOfMonth(new Date());
  let editing = null;     // { id } | { clockOut: true } | null
  let lastPunched = null, lastSavedId = null; // the day and shift just saved, highlighted once
  let payT = 0;
  let tickTimer = null;

  /* ---------------- local storage ---------------- */
  // Verdiento (…/paydial/), its preview (…/paydial-preview/) and Punchcard (…/punchcard/) share one
  // website address, so each keeps its own saved data under its own names and never touches the others'.
  // On Verdiento's own website the app is at /app/ (docs/HOSTING.md).
  const NS = IS_APP ? "paydial" : /^\/app\//.test(location.pathname) ? "verdiento" : /\/paydial-preview\//.test(location.pathname) ? "paydial-preview" : /\/punchcard-preview\//.test(location.pathname) ? "punchcard-preview" : /\/paydial\//.test(location.pathname) ? "paydial" : "punchcard";
  const PREVIEW = /-preview$/.test(NS);
  const sk = (k) => (NS === "punchcard" ? k : k.replace(/^punchcard\./, NS + "."));
  const DEMO = window.PaydialDemo || null; // ?demo: made-up data in this tab's memory, see demo.js
  const plain = {
    get(k) { try { return JSON.parse(localStorage.getItem(sk(k))); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(sk(k), JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(sk(k)); } catch {} },
  };
  // Tax details (church, family) and invoices (clients, tax number) are kept encrypted in the safe on this device
  // (vault.js). They're read once when you open the app and from memory after that. A browser without
  // such storage keeps them the ordinary way, as before.
  const VAULT = window.PaydialVault || null, MONEY = () => window.PaydialMoney || null;
  const SEALED = /^punchcard\.(tax|invoices)\.(?!anon$)/, sealed = new Map(), same = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
  let safe = null;
  const store = DEMO ? DEMO.store : {
    get: (k) => (safe && SEALED.test(k) ? same(sealed.get(k)) : plain.get(k)),
    set(k, v) {
      if (!safe || !SEALED.test(k)) { plain.set(k, v); return; }
      sealed.set(k, same(v)); safe.write(k, v).catch(() => plain.set(k, v)); // never lost: picked up again by openSafe
    },
    del(k) { if (safe && SEALED.test(k)) { sealed.delete(k); safe.remove(k).catch(() => {}); } plain.del(k); },
  };
  function closeSafe() { if (safe) safe.close(); safe = null; sealed.clear(); }
  // Invoices saved in two places are put together: none may get lost, and no number may be used twice.
  const joined = (a, b) => ({ ...a, ...b, clients: { ...a.clients, ...b.clients }, pending: { ...a.pending, ...b.pending }, next: Math.max(a.next || 1, b.next || 1), list: [...(a.list || []).filter((v) => !(b.list || []).some((x) => x.id === v.id)), ...(b.list || [])] });
  async function openSafe(uid) {
    closeSafe();
    if (DEMO || !VAULT || !VAULT.works) return;
    const box = VAULT.box(NS, uid, "private"), keys = ["tax", "invoices"].map((n) => `punchcard.${n}.${uid}`), got = new Map();
    try {
      await Promise.race([(async () => {
        await box.open();
        for (const k of keys) {
          const old = plain.get(k); let v = await box.read(k);
          if (old !== null) { // from before the safe existed, or from a moment when it couldn't be opened
            await box.write(k, v && k.includes(".invoices.") ? joined(v, old) : old); v = await box.read(k);
            plain.del(k);
          }
          if (v !== null) got.set(k, v);
        }
      })(), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 4000))]);
    } catch { box.close(); return; }
    got.forEach((v, k) => sealed.set(k, v)); safe = box;
    box.onchange(async (m) => { // changed in another window
      if (!m.name || safe !== box) return;
      try { const v = await box.read(m.name); if (v === null) sealed.delete(m.name); else sealed.set(m.name, v); paydaySig = ""; renderPaydays(); } catch {}
    });
  }

  // Show / hide on every password field, so people can check what they typed.
  document.querySelectorAll('input[type="password"]').forEach((inp) => {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "pw-toggle"; btn.textContent = "Show";
    btn.setAttribute("aria-label", "Show password"); btn.setAttribute("aria-pressed", "false");
    btn.addEventListener("click", () => {
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.setAttribute("aria-pressed", String(show));
      inp.focus();
    });
    const wrap = document.createElement("span");
    wrap.className = "pw-wrap";
    inp.replaceWith(wrap); wrap.append(inp, btn);
    // Hide it again whenever the form is sent or reset, so it's never left showing.
    if (inp.form) ["submit", "reset"].forEach((ev) => inp.form.addEventListener(ev, () => { if (inp.type === "text") btn.click(); }));
  });
  if (PREVIEW) {
    document.title = "Verdiento (preview)";
    const b = document.createElement("div");
    b.className = "preview-banner";
    b.setAttribute("role", "note");
    b.textContent = "Preview: changes being tested. The live app is not affected.";
    document.body.prepend(b);
  }
  if (DEMO && !SHOWCASE) {
    const b = document.createElement("div");
    b.className = "demo-banner";
    b.setAttribute("role", "note");
    b.innerHTML = '<span>Demo with made-up data. Try anything, nothing is saved.</span> <a>Leave the demo</a>';
    $("a", b).href = location.pathname;
    document.body.prepend(b);
  }
  const cacheKey = () => `punchcard.cache.${user.id}`;
  const outboxKey = () => `punchcard.outbox.${user.id}`;
  const taxKey = () => `punchcard.tax.${user ? user.id : "anon"}`;
  const ratesByYear = {}; // tax rates per year, see "paydays, tax and net pay" below
  const saveCache = () => store.set(cacheKey(), { settings, shifts, jobs });
  const saveOutbox = () => store.set(outboxKey(), outbox);
  // Changes the server refused. Kept (never silently thrown away) until you retry or discard them.
  let failed = [], failReason = "", healTried = false;
  const failedKey = () => `punchcard.failed.${user.id}`;
  const saveFailed = () => store.set(failedKey(), { ops: failed, reason: failReason });

  /* ---------------- time + money ---------------- */
  function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  function grossMinutes(s) {
    let mins = toMin(s.end) - toMin(s.start);
    if (mins < 0) mins += 1440; // overnight, e.g. 22:00 to 04:00
    return mins;
  }
  const shiftMinutes = (s) => Math.max(0, grossMinutes(s) - (Number(s.breakMin) || 0));
  const shiftHours = (s) => shiftMinutes(s) / 60;
  // The same limits the database enforces, applied before anything is sent.
  const clampRate = (v) => Math.min(100000, Math.max(0, Math.round((Number(v) || 0) * 100) / 100));
  const shiftPay = (s) => Math.round(shiftHours(s) * (Number(s.rate) || 0) * 100) / 100;

  // Building a formatter is slow and money is formatted many times a second, so each one is built once.
  const formatters = new Map();
  function fmtNum(opts, n) {
    const k = JSON.stringify(opts);
    if (!formatters.has(k)) formatters.set(k, new Intl.NumberFormat(LOCALE, opts));
    return formatters.get(k).format(n);
  }
  function fmtDate(d, opts) {
    const k = "d" + JSON.stringify(opts);
    if (!formatters.has(k)) formatters.set(k, new Intl.DateTimeFormat(LOCALE, opts));
    return formatters.get(k).format(d);
  }
  function money(n) {
    try { return fmtNum({ style: "currency", currency: settings.currency, maximumFractionDigits: 2 }, n); }
    catch { return n.toFixed(2); }
  }
  // Whole amounts, for small labels on the chart.
  function moneyShort(n) {
    try { return fmtNum({ style: "currency", currency: settings.currency, maximumFractionDigits: 0 }, n); }
    catch { return n.toFixed(0); }
  }
  // Hours for the screen use the language's decimal comma (5,5 in German); the CSV keeps 5.5.
  const hoursLabel = (h) => (LANG === "de" ? rawHours(h).replace(".", ",") : rawHours(h));
  function rawHours(h) {
    const r = Math.round(h * 100) / 100;
    if (Math.abs(r - Math.round(r)) < 1e-9) return String(Math.round(r));
    const tenths = r * 10;
    return Math.abs(tenths - Math.round(tenths)) < 1e-9 ? r.toFixed(1) : r.toFixed(2);
  }
  function durationLabel(mins) {
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = Math.round(mins % 60);
    return [d && `${d}d`, (h || d) && `${h}h`, m && `${m}m`].filter(Boolean).join(" ") || "0h";
  }

  /* ---------------- row mapping ---------------- */
  const toRow = (s) => ({
    id: s.id, user_id: user.id, job_id: s.jobId || null, date: s.date, start_time: s.start, end_time: s.end,
    break_min: Number(s.breakMin) || 0, rate: Number(s.rate) || 0, note: s.note || "",
    updated_at: new Date().toISOString(),
  });
  const fromRow = (r) => ({
    id: r.id, jobId: r.job_id || null, date: r.date, start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5),
    breakMin: Number(r.break_min) || 0, rate: Number(r.rate) || 0, note: r.note || "",
  });
  // Pay schedule columns (supabase.sql section 7) are optional: until they exist the schedule
  // stays on this device, and rows are sent without them so nothing is refused.
  const payColumns = () => jobs.some((j) => j.payDay !== undefined);
  const jobToRow = (j) => {
    const row = {
      id: j.id, user_id: user.id, name: j.name, rate: Number(j.rate) || 0, color: Number(j.color) || 0,
      archived: !!j.archived, sort: Number(j.sort) || 0, updated_at: new Date().toISOString(),
    };
    const pay = Object.assign({}, jobById(j.id) || {}, j); // the job editor doesn't carry the schedule
    if (payColumns() && pay.payDay !== undefined) {
      Object.assign(row, { pay_kind: pay.payKind, pay_period_end: pay.payPeriodEnd, pay_day: pay.payDay, pay_main: !!pay.payMain });
    }
    return row;
  };
  const jobFromRow = (r) => Object.assign({
    id: r.id, name: r.name || "", rate: Number(r.rate) || 0, color: Number(r.color) || 0, archived: !!r.archived, sort: Number(r.sort) || 0,
  }, "pay_day" in r ? {
    payKind: r.pay_kind || "parttime", payPeriodEnd: Number(r.pay_period_end) || 0, payDay: Number(r.pay_day) || 0, payMain: !!r.pay_main,
  } : {});

  /* ---------------- jobs ---------------- */
  // Twelve colours, ordered so that neighbours stay apart on the light and the dark theme, also for colour-blind people.
  // Mid-tones that stand out (3:1 or more) on both the light and the dark background.
  // Bright enough to read on the ember dial, deep enough to see on white.
  const JOB_COLORS = [0, 1, 2, 3, 4, 5].map((n) => `var(--job-${n})`); // style.css has a value for each theme
  const jobColor = (j) => JOB_COLORS[((j && j.color) || 0) % JOB_COLORS.length];
  const jobById = (id) => (id && jobs.find((j) => j.id === id)) || null;
  // Self-employed jobs are billed (invoice.js), not paid as wages: no payslip, no wage tax.
  const INV = () => window.PaydialInvoices;
  const billedJob = (id) => !!INV() && INV().isClient(id);
  const wageJobs = () => activeJobs().filter((j) => !billedJob(j.id));
  const activeJobs = () => jobs.filter((j) => !j.archived).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const lastJobKey = () => `punchcard.lastJob.${user.id}`;
  // The job to suggest: the one you last used, or your first job.
  function defaultJobId() {
    const list = activeJobs(), last = store.get(lastJobKey());
    return (list.find((j) => j.id === last) || list[0] || {}).id || null;
  }
  // Settings are saved as partial rows, so saving your rate on the laptop
  // can never wipe a clock-in made on the phone (and vice versa).
  const settingsPatch = (patch) => ({ user_id: user.id, ...patch, updated_at: new Date().toISOString() });
  function mergeSettings(base, row) {
    const s = { ...(base || { name: "", rate: 0, currency: "EUR", active_start: null }) };
    if ("name" in row) s.name = row.name || "";
    if ("rate" in row) s.rate = Number(row.rate) || 0;
    if ("currency" in row) s.currency = row.currency || "EUR";
    if ("active_start" in row) s.active_start = row.active_start || null;
    if ("active_job_id" in row) s.active_job_id = row.active_job_id || null;
    return s;
  }

  /* ---------------- toast + sync pill ---------------- */
  let toastT, toastDo = null;
  function hideToast() {
    clearTimeout(toastT); toastDo = null;
    const t = $("#toast");
    t.classList.remove("show");
    if (t.hidePopover && t.matches(":popover-open")) t.hidePopover();
  }
  // action: { label, run }, for example Undo. Longer messages stay up longer, so there's time to read them.
  function toast(msg, action = null) {
    const t = $("#toast"), btn = $("#toastBtn");
    hideToast();
    $("#toastMsg").textContent = msg;
    $("#toastSay").textContent = msg; // read out by screen readers
    btn.hidden = !action;
    if (action) { btn.textContent = action.label; toastDo = action.run; }
    // As a popover it sits above open dialogs instead of behind them.
    if (t.showPopover) t.showPopover();
    t.classList.add("show");
    toastT = setTimeout(hideToast, action ? 7000 : Math.min(8000, Math.max(3000, 1200 + msg.length * 55)));
  }
  $("#toastBtn").addEventListener("click", () => { const run = toastDo; hideToast(); if (run) run(); });

  function setSync(state) {
    const pill = $("#syncPill");
    if (state === "ok" && pill.dataset.state === "saving") play($("i", pill), [{ transform: "scale(1)" }, { transform: "scale(1.9)" }, { transform: "scale(1)" }], { duration: 420 });
    pill.dataset.state = state;
    const n = outbox.length;
    $("span", pill).textContent =
      state === "saving" ? "Saving…" :
      state === "offline" ? (n ? `Offline, ${n} to sync` : "Offline") :
      "Synced";
  }

  /* ---------------- outbox ---------------- */
  const opKey = (op) => `${op.table}:${op.op === "delete" ? op.id : (op.row.id || op.row.user_id)}:${op.table === "settings" ? Object.keys(op.row).sort().join() : ""}`;

  function applyLocal(op) {
    if (op.table === "settings") {
      settings = mergeSettings(settings, op.row);
    } else if (op.table === "jobs") {
      if (op.op === "delete") jobs = jobs.filter((j) => j.id !== op.id);
      else {
        const j = jobFromRow(op.row), i = jobs.findIndex((x) => x.id === j.id);
        if (i >= 0) jobs[i] = j; else jobs.push(j);
      }
    } else if (op.op === "delete") {
      shifts = shifts.filter((s) => s.id !== op.id);
    } else {
      const s = fromRow(op.row);
      const i = shifts.findIndex((x) => x.id === s.id);
      if (i >= 0) shifts[i] = s; else shifts.push(s);
    }
  }

  let dataRev = 0; // goes up with every change made here, so a slower answer from the server can't undo it
  function queue(...ops) {
    dataRev++;
    for (const op of ops) {
      applyLocal(op);
      const k = opKey(op);
      // Replace an older pending change to the same row, unless it's being sent right now.
      outbox = outbox.filter((o, i) => !(opKey(o) === k && !(flushing && i === 0)));
      // A delete supersedes any pending upsert of that shift.
      if (op.op === "delete") outbox = outbox.filter((o, i) => !(o.table === op.table && o.op === "upsert" && o.row.id === op.id && !(flushing && i === 0)));
      outbox.push(op);
    }
    saveOutbox();
    saveCache();
    if (appOpen) render();
    flush();
  }

  // Worth retrying later: no connection, or the login token needs renewing.
  function isRetryable(err) {
    if (!navigator.onLine) return true;
    if (!err) return false;
    const msg = err.message || "";
    if (/fetch|network|timeout|timed out|abort|load failed/i.test(msg)) return true;
    if (/jwt|token|not authenticated|auth/i.test(msg) || err.code === "PGRST301" || err.status === 401) return true;
    return !err.code;
  }

  async function send(op) {
    try {
      const q = sb.from(op.table);
      // A partial settings change (e.g. just the clock-in time) only updates the row that's there.
      // An upsert would create a missing row from the database's blanks: no name, USD, rate 0.
      if (op.table === "settings" && op.op === "upsert" && !("currency" in op.row)) {
        const { data, error } = await q.update(op.row).eq("user_id", op.row.user_id).select("user_id");
        if (error) return error;
        if (data && data.length) return null;
        if (!settings || !settings.currency) return { message: "your name and currency aren't saved yet", code: "PC001" };
        const res = await sb.from("settings").upsert({ name: settings.name || "", rate: Number(settings.rate) || 0, currency: settings.currency, ...op.row });
        return res.error || null;
      }
      const res = op.op === "delete" ? await q.delete().eq("id", op.id) : await q.upsert(op.row);
      return res.error || null;
    } catch (e) {
      return { message: String(e), code: "" };
    }
  }

  // The server can be busy while you're online: try again by itself, waiting longer each time (5 s to 1 min).
  let retryT = 0, retries = 0;
  function retryLater() {
    clearTimeout(retryT);
    retryT = setTimeout(flush, Math.min(60000, 5000 * 2 ** retries++));
  }

  async function flush() {
    if (flushing || !sb || !user || !authed) return;
    if (!outbox.length) { if (appOpen) setSync(navigator.onLine ? "ok" : "offline"); return; }
    flushing = true;
    const uid = user.id;
    try { await sendOutbox(uid); }
    finally { flushing = false; }
    if (user && user.id !== uid) { flush(); return; } // someone else signed in meanwhile: send theirs
    if (user && authed && appOpen && !outbox.length) setSync(navigator.onLine ? "ok" : "offline");
  }
  // Signing out (here or elsewhere) can happen while a change is on its way, so check after every wait.
  async function sendOutbox(uid) {
    const here = () => user && user.id === uid;
    // The database refuses changes until two-step sign-in is passed; keep them queued, don't lose them.
    if (await mfaPending() || !here()) return;
    if (appOpen) setSync("saving");
    let rejected = false;
    while (outbox.length) {
      const err = await send(outbox[0]);
      if (!here()) return;
      if (err && isRetryable(err)) { if (appOpen) setSync("offline"); retryLater(); return; }
      retries = 0;
      if (err) {
        rejected = true;
        failed.push(outbox[0]); failReason = err.message || "the server refused it";
        saveFailed();
      }
      outbox.shift();
      saveOutbox();
    }
    if (rejected) { renderFailBar(); refresh(); } // put the screen back in line with what's really saved
  }

  /* ---------------- load from server ---------------- */
  async function fetchAllShifts() {
    const all = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from("shifts").select("*").order("date").order("id").range(from, from + PAGE - 1);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < PAGE) return all;
    }
  }

  // One load at a time. Asking again while one is running repeats it once it's done, so an older answer
  // can never land on top of a newer one.
  let refreshing = null, refreshAgain = false;
  function refresh() {
    if (refreshing) { refreshAgain = true; return refreshing; }
    refreshing = (async () => {
      let ok = false, n = 0;
      do { refreshAgain = false; ok = await refreshOnce(); } while (refreshAgain && user && ++n < 5);
      return ok;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function refreshOnce() {
    if (!sb || !user || !authed) return false;
    const uid = user.id, rev = dataRev;
    // Without the second step the database would answer "no rows"; never mistake that for "no shifts".
    if (await mfaPending()) return false;
    try {
      const [rows, st, jb] = await Promise.all([
        fetchAllShifts(),
        sb.from("settings").select("*").maybeSingle(),
        sb.from("jobs").select("*").order("sort"),
      ]);
      if (st.error) throw st.error;
      if (jb.error) throw jb.error;
      if (!user || user.id !== uid) return false; // signed out meanwhile
      if (rev !== dataRev) { refreshAgain = true; return true; } // you changed something meanwhile: load again
      const had = settings;
      shifts = rows.map(fromRow);
      jobs = (jb.data || []).map(jobFromRow);
      settings = st.data ? mergeSettings(null, st.data) : null;
      outbox.forEach(applyLocal); // keep changes that haven't reached the server yet
      failed.forEach(applyLocal); // and the refused ones, until you retry or discard them
      // This device knows your settings but the server has none (e.g. the first save was refused):
      // keep them on screen and send them again, once, instead of dropping you back to setup.
      if (!settings && had && !healTried) {
        healTried = true;
        settings = had;
        queue({ table: "settings", op: "upsert", row: settingsPatch({
          name: had.name || "", rate: Number(had.rate) || 0, currency: had.currency || "EUR",
          active_start: had.active_start || null, active_job_id: jobById(had.active_job_id) ? had.active_job_id : null,
        }) });
      }
      if (settings) saveCache();
      if (appOpen) { render(); if (!outbox.length) setSync("ok"); }
      return true;
    } catch (e) {
      if (appOpen) setSync(isRetryable(e) ? "offline" : "ok");
      return false;
    }
  }

  // If the session has dropped to "password only" on an account with two-step sign-in,
  // ask for the authenticator code before anything else is read or written.
  async function mfaPending() {
    if (!(await needsMfa())) return false;
    if (user && !mfaThen) { // not already asking
      const u = user;
      showMfa(async () => { await startSession(u); }, "Enter the 6-digit code from your authenticator app to keep using Verdiento.");
    }
    return true;
  }

  let refreshT;
  const refreshSoon = () => { clearTimeout(refreshT); refreshT = setTimeout(refresh, 400); };

  function subscribe() {
    if (channel || !sb.channel) return;
    channel = sb.channel(`punchcard-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "shifts", filter: `user_id=eq.${user.id}` }, refreshSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "settings", filter: `user_id=eq.${user.id}` }, refreshSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `user_id=eq.${user.id}` }, refreshSoon)
      .subscribe();
  }

  /* ---------------- sign-in screens ---------------- */
  const SCREENS = ["notConfigured", "loadFailed", "signInForm", "signUpForm", "resetForm", "verifyForm", "mfaForm", "newPassForm", "profileForm", "jobsForm"];

  function fillCurrencies() {
    document.querySelectorAll(".currencySelect").forEach((sel) => {
      sel.innerHTML = CURRENCIES.map((c) => `<option value="${c}">${c}</option>`).join("");
    });
  }

  // Verdiento is made for work in Germany, so euros come first; other currencies stay available.
  function guessCurrency() {
    const loc = Intl.NumberFormat().resolvedOptions().locale || navigator.language || "";
    const region = (loc.split("-")[1] || "").toUpperCase();
    const map = { IN: "INR", GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", CH: "CHF", JP: "JPY", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN" };
    const euro = ["DE", "AT", "FR", "IT", "ES", "NL", "BE", "IE", "PT", "FI", "GR", "LU", "SK", "SI", "EE", "LV", "LT", "MT", "CY", "HR"];
    const c = euro.includes(region) || !map[region] || region === "US" ? "EUR" : map[region];
    return CURRENCIES.includes(c) ? c : "EUR";
  }

  function showScreen(id, lead) {
    appOpen = false;
    clearInterval(tickTimer);
    hideSplash();
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    $("#app").hidden = true;
    $("#lock").hidden = false;
    SCREENS.forEach((x) => { $("#" + x).hidden = x !== id; });
    const front = !IS_APP && (id === "signInForm" || id === "signUpForm"); // website visitors also see what Verdiento is
    $("#lock").classList.toggle("landing", front);
    const el = $("#" + id);
    const leadEl = $(".lead", el);
    if (leadEl) {
      if (!leadEl.dataset.default) leadEl.dataset.default = leadEl.textContent;
      leadEl.textContent = lead || leadEl.dataset.default;
    }
    const err = $(".error", el); if (err) err.textContent = "";
    stagger([...el.children].filter((x) => !x.hidden), { x: 22, step: 45 });
    resetMeters();
    if (id !== "mfaForm") mfaThen = null; // leaving the code screen cancels what it was going to do
    if (id === "profileForm" && !el.dataset.ready) {
      el.dataset.ready = "1";
      el.currency.value = guessCurrency();
      fillJobEditor(el, []);
    }
    // Jobs already on the server: show them, so finishing setup never creates duplicates.
    if (id === "profileForm" && user && activeJobs().length) fillJobEditor(el, activeJobs());
    if (id === "jobsForm") fillJobEditor(el, [{ name: "", rate: settings && settings.rate ? settings.rate : "" }]);
    const first = $("input", el);
    if (first && !isIOS && !(front && innerWidth < 900)) setTimeout(() => first.focus({ preventScroll: true }), 30); // iOS: don't pop the keyboard uninvited
  }
  document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => {
    const from = b.closest("form"), to = $("#" + b.dataset.show);
    if (from && from.email && to.email && from.email.value) to.email.value = from.email.value;
    showScreen(b.dataset.show);
  }));

  async function withBusy(form, label, fn) {
    const btn = $("button[type=submit]", form), was = btn.textContent;
    btn.disabled = true; btn.textContent = label; btn.classList.add("busy");
    try { await fn(); }
    catch (e) { $(".error", form).textContent = e.friendly ? e.message : friendlyAuthError(e); shake($(".error", form)); }
    finally { btn.disabled = false; btn.textContent = was; btn.classList.remove("busy"); }
  }

  function friendlyAuthError(err) {
    const m = (err && err.message) || "";
    if (/totp|mfa|factor|challenge/i.test(m)) return "That authenticator code isn't right. Codes change every 30 seconds: enter the one showing now.";
    if (/invalid login/i.test(m)) return "That email and password don't match. Check them and try again.";
    if (/not confirmed/i.test(m)) return "Confirm your email first with the code we sent you.";
    if (/not invited/i.test(m)) return "New accounts are limited to invited emails at the moment. Contact us (see Legal notice) to be added.";
    if (/database error saving new user/i.test(m)) return "The account couldn't be created. Try again in a minute. If it keeps happening, contact us (see Legal notice).";
    if (/already registered|already exists/i.test(m)) return "There's already an account with that email. Sign in instead.";
    if (/signups? not allowed|disabled/i.test(m)) return "New accounts are paused at the moment. Please try again later.";
    if (/expired|invalid.*(otp|token)|token.*(expired|invalid)/i.test(m)) return "That code is wrong or has expired. Check the latest email, or send a new code.";
    if (/rate limit|too many|security purposes/i.test(m)) return "Too many tries. Wait a minute, then try again.";
    if (/same.*password|different from the old/i.test(m)) return "Choose a password you haven't used here before.";
    if (/password/i.test(m) && /(least|short|weak|characters|pwned|leaked)/i.test(m)) return "Choose a stronger password: 8+ characters with letters and numbers, not one used on other sites.";
    if (!navigator.onLine || /fetch|network/i.test(m)) return "Can't reach the server. Check your connection and try again.";
    return m || "Something went wrong. Try again.";
  }

  // The app checks these too, so you get a clear message before anything is sent.
  // (Set the same minimum in Supabase: see the README.)
  function passwordProblem(pw, pw2, email) {
    if (pw.length < 8) return "Use at least 8 characters for your password.";
    if (pw.length > 72) return "Keep your password to 72 characters or fewer.";
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use both letters and numbers in your password.";
    const local = (email || "").split("@")[0].toLowerCase();
    if (local.length >= 4 && pw.toLowerCase().includes(local)) return "Don't put your email name in your password.";
    if (/^(password|qwerty|letmein|welcome|punchcard|paydial|verdiento)\d*$/i.test(pw)) return "That password is too easy to guess. Pick another.";
    if (pw2 !== undefined && pw !== pw2) return "The two passwords don't match.";
    return "";
  }
  // Our own messages are already worded for people; don't pass them through friendlyAuthError.
  const fail = (msg) => { const e = new Error(msg); e.friendly = true; throw e; };

  // Has this password turned up in a known data leak? Uses the Pwned Passwords "range" check:
  // only the first 5 characters of the password's SHA-1 hash leave the device, never the password.
  // If the check can't run (offline, blocked), it's skipped rather than blocking you.
  async function timesLeaked(pw) {
    try {
      const bytes = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(pw)));
      const hash = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`,
        { signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
      clearTimeout(t);
      if (!res.ok) return 0;
      const suffix = hash.slice(5);
      for (const line of (await res.text()).split("\n")) {
        const [s, n] = line.trim().split(":");
        if (s === suffix) return Number(n) || 0;
      }
    } catch {}
    return 0;
  }
  async function checkNewPassword(pw, pw2, email) {
    const problem = passwordProblem(pw, pw2, email);
    if (problem) fail(problem);
    const n = await timesLeaked(pw);
    if (n > 0) fail(`This password has appeared ${n.toLocaleString(LOCALE)} time${n === 1 ? "" : "s"} in data leaks from other websites, so attackers try it first. Choose a different one.`);
  }

  // Strength meter under every "new password" box.
  function pwScore(pw) {
    if (!pw) return 0;
    let s = (pw.length >= 8) + (pw.length >= 12) + (pw.length >= 16) + (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) + (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw));
    if (passwordProblem(pw) || /(.)\1\1/.test(pw) || /0123|1234|2345|abcd|qwer|asdf/i.test(pw)) s = Math.min(s, 1);
    return Math.max(1, Math.min(4, s));
  }
  const PW_LABELS = ["", "Weak", "Okay", "Strong", "Very strong"];
  const meters = [];
  document.querySelectorAll('input[autocomplete="new-password"]:not([name="password2"])').forEach((input) => {
    const m = document.createElement("div");
    m.className = "pw-meter";
    m.setAttribute("aria-live", "polite");
    m.innerHTML = "<i></i><i></i><i></i><i></i><span></span>";
    input.closest("label").after(m);
    const update = () => { const s = pwScore(input.value); m.dataset.score = s; $("span", m).textContent = s ? PW_LABELS[s] : ""; };
    input.addEventListener("input", update);
    meters.push(update);
    update();
  });
  const resetMeters = () => meters.forEach((u) => u());

  // Slow down password guessing on this device (Supabase also rate-limits on its side).
  // Kept in storage so reloading the page doesn't reset it.
  const guard = store.get("punchcard.signinGuard") || { n: 0, until: 0 };
  const saveGuard = () => store.set("punchcard.signinGuard", guard);

  $("#signInForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    const wait = Math.ceil((guard.until - Date.now()) / 1000);
    if (wait > 0) { $(".error", f).textContent = `Too many wrong passwords. Wait ${wait} seconds, then try again.`; return; }
    withBusy(f, "Signing in…", async () => {
      const email = f.email.value.trim();
      ownSignIn = true;
      const { data, error } = await sb.auth.signInWithPassword({ email, password: f.password.value });
      if (error) {
        ownSignIn = false;
        if (/not confirmed/i.test(error.message || "")) {
          f.password.value = "";
          await sb.auth.resend({ type: "signup", email }).catch(() => {});
          showVerify(email, "signup", `Your email isn't confirmed yet. We've sent a new code to ${email}.`);
          return;
        }
        if (/invalid login/i.test(error.message || "")) {
          guard.n++;
          if (guard.n >= 5) guard.until = Date.now() + Math.min(300, 30 * 2 ** (guard.n - 5)) * 1000;
          saveGuard();
        }
        throw error;
      }
      guard.n = 0; guard.until = 0; saveGuard();
      f.password.value = "";
      if (await needsMfa()) { showMfa(() => startSession(data.user)); return; }
      await startSession(data.user);
    });
  });

  /* ---------------- two-step sign-in (authenticator app, TOTP) ---------------- */
  let mfaOn = false;        // this account has a verified authenticator
  let mfaThen = null;       // what to do once the code is accepted
  let mfaFails = 0, mfaWaitUntil = 0;
  async function aal() {
    try { const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); return data || {}; } catch { return {}; }
  }
  // True when the account has two-step sign-in but this session hasn't passed it yet.
  const needsMfa = async () => { const a = await aal(); return a.nextLevel === "aal2" && a.currentLevel !== "aal2"; };
  async function verifiedTotp() {
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) throw error;
    return (data.all || data.totp || []).find((x) => x.factor_type === "totp" && x.status === "verified") || null;
  }
  async function verifyTotp(factorId, raw) {
    const code = String(raw).replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) fail("Enter the 6-digit code from your authenticator app.");
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) throw error;
  }
  const mf = $("#mfaForm");
  function showMfa(then, lead) {
    mf.code.value = "";
    showScreen("mfaForm", lead);
    mfaThen = then;
  }
  mf.addEventListener("submit", (e) => {
    e.preventDefault();
    withBusy(mf, "Checking…", async () => {
      const wait = Math.ceil((mfaWaitUntil - Date.now()) / 1000);
      if (wait > 0) fail(`Too many wrong codes. Wait ${wait} seconds, then try the code showing now.`);
      const factor = await verifiedTotp();
      if (factor) {
        try { await verifyTotp(factor.id, mf.code.value); }
        catch (err) {
          if (!err.friendly) { mfaFails++; if (mfaFails >= 5) mfaWaitUntil = Date.now() + 30000 * 2 ** Math.min(4, mfaFails - 5); }
          throw err;
        }
      }
      mfaFails = 0;
      mf.code.value = "";
      const then = mfaThen; mfaThen = null;
      if (then) {
        try { await then(); }
        catch (err) { if (!$("#mfaForm").hidden) mfaThen = then; throw err; } // still here: let them retry
      }
    });
  });
  $("#mfaCancel").addEventListener("click", async () => {
    mfaThen = null;
    try { await sb.auth.signOut({ scope: "local" }); } catch {}
    user = null; authed = false;
    showScreen("signInForm", "Signed out. If you've lost your authenticator app, contact us (see Legal notice) to turn two-step sign-in off for your account.");
  });

  $("#signUpForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    withBusy(f, "Creating account…", async () => {
      const email = f.email.value.trim().toLowerCase();
      await checkNewPassword(f.password.value, f.password2.value, email);
      const { data, error } = await sb.auth.signUp({
        email, password: f.password.value,
        options: { emailRedirectTo: SITE_URL },
      });
      if (error) throw error;
      f.password.value = ""; f.password2.value = "";
      if (data.session) { await startSession(data.user); return; } // email confirmation is off in Supabase
      // Supabase sends no email when the address already has a confirmed account (so nobody can probe
      // which emails are registered) and returns the user with no identities. Say so instead of waiting for a code.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        $("#signInForm").email.value = email;
        showScreen("signInForm", `${email} already has an account, so no code was sent. Sign in with its password, or tap “Forgot password?” to set a new one.`);
        return;
      }
      showVerify(email, "signup", `Enter the code we sent to ${email}. (Already have an account? Sign in instead.)`);
    });
  });

  /* ---------------- email codes (OTP) ---------------- */
  // One screen for both: confirming a new account ("signup") and resetting a password ("recovery").
  // Codes work in the installed iPhone app, where email links would open Safari instead.
  const vf = $("#verifyForm");
  let verifying = { email: "", mode: "signup" };
  let resendReadyAt = 0, resendT = 0;
  function resendTick() {
    const left = Math.ceil((resendReadyAt - Date.now()) / 1000), btn = $("#resendBtn");
    btn.disabled = left > 0;
    btn.textContent = left > 0 ? `Send a new code (${left}s)` : "Send a new code";
    clearTimeout(resendT);
    if (left > 0) resendT = setTimeout(resendTick, 1000);
  }
  let codeFails = 0; // wrong codes for the current email; after 5 you need a fresh code
  const MAX_CODE_TRIES = 5;
  function showVerify(email, mode, lead) {
    // Codes come from a personal mail server, so mail apps often file them away: say where to look.
    lead += " Not there after a minute? Check Spam and Promotions, and use the newest email.";
    verifying = { email, mode };
    codeFails = 0;
    vf.code.value = ""; vf.password.value = ""; vf.password2.value = "";
    $(".recovery-only", vf).hidden = mode !== "recovery";
    $("button[type=submit]", vf).textContent = mode === "recovery" ? "Set new password" : "Confirm account";
    showScreen("verifyForm", lead);
    resendReadyAt = Date.now() + 60000;
    resendTick();
  }
  vf.addEventListener("submit", (e) => {
    e.preventDefault();
    withBusy(vf, "Checking…", async () => {
      if (codeFails >= MAX_CODE_TRIES) fail("Too many wrong codes. Tap “Send a new code” and use the code in the newest email.");
      const token = vf.code.value.replace(/\D/g, "");
      if (!/^\d{6,10}$/.test(token)) fail("Enter the code from the email. It's just numbers.");
      const { email, mode } = verifying;
      const newPw = vf.password.value;
      if (mode === "recovery") await checkNewPassword(newPw, vf.password2.value, email);
      ownSignIn = true;
      const { data, error } = await sb.auth.verifyOtp({ email, token, type: mode });
      if (error) ownSignIn = false;
      if (error) {
        if (/expired|invalid/i.test(error.message || "")) codeFails++;
        throw error;
      }
      vf.code.value = ""; vf.password.value = ""; vf.password2.value = "";
      const u = data.user || data.session.user;
      const finish = async () => {
        if (mode === "recovery") {
          const { error: e2 } = await sb.auth.updateUser({ password: newPw });
          if (e2) throw e2;
          toast("Password changed. You're signed in.");
        } else {
          toast("Email confirmed. Welcome!");
        }
        await startSession(u);
      };
      // An account with two-step sign-in needs the authenticator code too, even when resetting the password.
      if (await needsMfa()) { showMfa(finish, "One more step: enter the 6-digit code from your authenticator app."); return; }
      await finish();
    });
  });
  $("#resendBtn").addEventListener("click", async () => {
    const { email, mode } = verifying, err = $(".error", vf);
    codeFails = 0;
    resendReadyAt = Date.now() + 60000;
    resendTick();
    const { error } = mode === "recovery"
      ? await sb.auth.resetPasswordForEmail(email, { redirectTo: SITE_URL })
      : await sb.auth.resend({ type: "signup", email });
    err.textContent = error ? friendlyAuthError(error) : "";
    if (!error) toast("New code sent. Use the newest email.");
  });
  $("#verifyBack").addEventListener("click", () => showScreen(verifying.mode === "recovery" ? "resetForm" : "signUpForm"));

  $("#resetForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    withBusy(f, "Sending…", async () => {
      const email = f.email.value.trim().toLowerCase();
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: SITE_URL });
      if (error) throw error;
      $("#signInForm").email.value = email;
      showVerify(email, "recovery", `If ${email} has an account, we've sent it a code. Enter it with your new password.`);
    });
  });

  // Reached from a reset *link* (older emails): just pick a new password.
  $("#newPassForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    withBusy(f, "Saving…", async () => {
      const pw = f.password.value;
      await checkNewPassword(pw, f.password2.value);
      const finish = async () => {
        const { data, error } = await sb.auth.updateUser({ password: pw });
        if (error) throw error;
        f.password.value = ""; f.password2.value = "";
        recovering = false;
        history.replaceState(null, "", location.pathname + location.search);
        toast("Password changed.");
        await startSession(data.user);
      };
      if (await needsMfa()) { showMfa(finish, "One more step: enter the 6-digit code from your authenticator app."); return; }
      await finish();
    });
  });

  /* ---------------- job list editor (first setup, the one-time jobs screen, and Settings) ---------------- */
  function addJobRow(box, j = {}) {
    const rows = [...box.querySelectorAll(".job-row")];
    const used = new Set(rows.map((r) => Number(r.dataset.color)));
    let color = Number.isInteger(j.color) ? j.color : -1;
    if (color < 0) { color = 0; while (used.has(color) && color < JOB_COLORS.length - 1) color++; }
    const row = document.createElement("div");
    row.className = "job-row";
    row.dataset.id = j.id || "";
    row.dataset.color = color;
    row.innerHTML = `<span class="swatch" aria-hidden="true"></span>
      <input class="job-name" aria-label="Job name" placeholder="${rows.length ? "e.g. Café" : "e.g. Shop"}" maxlength="40" autocomplete="off" enterkeyhint="next">
      <input class="job-rate" aria-label="Hourly pay" placeholder="Per hour" type="number" min="0" max="100000" step="0.01" inputmode="decimal">
      <button type="button" class="btn icon job-del" aria-label="Remove this job">×</button>`;
    $(".swatch", row).style.setProperty("--c", JOB_COLORS[color % JOB_COLORS.length]);
    $(".job-name", row).value = j.name || "";
    $(".job-rate", row).value = j.rate === undefined || j.rate === "" ? "" : j.rate;
    $(".job-del", row).addEventListener("click", () => {
      if (box.querySelectorAll(".job-row").length > 1) row.remove();
      else { $(".job-name", row).value = ""; $(".job-rate", row).value = ""; }
    });
    box.appendChild(row);
    if (appOpen || rows.length) play(row, [{ opacity: 0, transform: "translateY(-10px)" }, { opacity: 1, transform: "none" }], { duration: 320 });
    return row;
  }
  function fillJobEditor(form, list) {
    const box = $("[data-editor]", form);
    box.textContent = "";
    (list.length ? list : [{}]).forEach((j) => addJobRow(box, j));
  }
  document.querySelectorAll("[data-add-job]").forEach((b) => b.addEventListener("click", () => {
    const box = $("[data-editor]", b.closest("form"));
    if (box.querySelectorAll(".job-row").length >= 20) { toast("That's the most jobs you can add here."); return; }
    const row = addJobRow(box);
    $(".job-name", row).focus();
  }));
  // Read the rows into jobs. Blank rows are skipped; half-filled ones get a clear message.
  function readJobEditor(form) {
    const out = [], seen = new Set();
    form.querySelectorAll(".job-row").forEach((r) => {
      const name = $(".job-name", r).value.trim().replace(/\s+/g, " "), rateRaw = $(".job-rate", r).value.trim();
      if (!name && !rateRaw) return;
      if (!name) fail("Give every job a name, like Warehouse or Restaurant.");
      if (rateRaw === "" || !(Number(rateRaw) >= 0)) fail(`Add the hourly pay for ${name}.`);
      if (Number(rateRaw) > 100000) fail(`The hourly pay for ${name} is too high. Check it.`);
      const key = name.toLowerCase();
      if (seen.has(key)) fail(`You've added "${name}" twice. Give each job a different name.`);
      seen.add(key);
      out.push({ id: r.dataset.id || uuid(), name: name.slice(0, 40), rate: clampRate(rateRaw), color: Number(r.dataset.color) || 0, archived: false, sort: out.length });
    });
    if (!out.length) fail("Add at least one job, with its hourly pay.");
    return out;
  }
  // The changes needed to turn the current jobs into `list`. A removed job that has shifts is
  // archived (hidden from the pickers, kept for history); one with no shifts is deleted.
  function jobOps(list) {
    const ops = [];
    list.forEach((j) => {
      const old = jobById(j.id);
      if (!old || old.name !== j.name || old.rate !== j.rate || old.sort !== j.sort || old.color !== j.color || old.archived) {
        ops.push({ table: "jobs", op: "upsert", row: jobToRow(j) });
      }
    });
    activeJobs().filter((o) => !list.some((j) => j.id === o.id)).forEach((o) => {
      if (shifts.some((s) => s.jobId === o.id) || (settings && settings.active_job_id === o.id)) ops.push({ table: "jobs", op: "upsert", row: jobToRow({ ...o, archived: true }) });
      else ops.push({ table: "jobs", op: "delete", id: o.id });
    });
    return ops;
  }
  // Older shifts (from before jobs existed) go under the first job.
  function adoptOrphans(jobId) {
    const ops = shifts.filter((s) => !s.jobId).map((s) => ({ table: "shifts", op: "upsert", row: toRow({ ...s, jobId }) }));
    if (settings && settings.active_start && !jobById(settings.active_job_id)) ops.push({ table: "settings", op: "upsert", row: settingsPatch({ active_job_id: jobId }) });
    return ops;
  }
  const formError = (form, e) => { $(".error", form).textContent = e.friendly ? e.message : "Something went wrong. Try again."; shake($(".error", form)); };

  $("#profileForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    let list;
    try { list = readJobEditor(f); } catch (err) { formError(f, err); return; }
    // Jobs first: the settings and shifts that point at them are sent after.
    queue(...jobOps(list),
      { table: "settings", op: "upsert", row: settingsPatch({ name: f.name.value.trim().slice(0, 60), rate: list[0].rate, currency: f.currency.value }) });
    store.set(lastJobKey(), list[0].id);
    openApp();
    subscribe();
  });

  $("#jobsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    let list;
    try { list = readJobEditor(f); } catch (err) { formError(f, err); return; }
    const orphans = shifts.filter((s) => !s.jobId).length;
    queue(...jobOps(list), ...adoptOrphans(list[0].id));
    store.set(lastJobKey(), list[0].id);
    openApp();
    subscribe();
    toast(orphans ? `Jobs saved. Your ${orphans} earlier shift${orphans === 1 ? "" : "s"} went under ${list[0].name}.` : "Jobs saved.");
  });

  let sessionRun = 0;
  async function startSession(u, { offline = false } = {}) {
    const mine = ++sessionRun;
    await openSafe(u.id);
    if (mine !== sessionRun) return; // signed out, or signed in again, in the meantime
    user = { id: u.id, email: u.email };
    store.set("punchcard.lastUser", user);
    outbox = store.get(outboxKey()) || [];
    const f = store.get(failedKey()) || {};
    failed = f.ops || []; failReason = f.reason || ""; healTried = false;
    const cached = store.get(cacheKey());
    settings = cached ? cached.settings : null;
    shifts = cached ? cached.shifts || [] : [];
    jobs = cached ? cached.jobs || [] : [];
    outbox.forEach(applyLocal);
    if (settings && (jobs.length || offline)) openApp(); // show what we have instantly
    if (offline) { authed = false; if (!settings) showScreen("loadFailed"); else setSync("offline"); return; }
    // A saved login can outlive its account (deleted on another device, or by the owner).
    // Ask the server; if the account is gone, go back to sign-in instead of a setup screen that can't save.
    try {
      const { data: got, error } = await sb.auth.getUser();
      if (!error && got) checkSignIns(got.user);
      if (error && (error.status === 401 || error.status === 403 || /not exist|not found/i.test(error.message || ""))) {
        clearLocal();
        try { await sb.auth.signOut({ scope: "local" }); } catch {}
        showScreen("signInForm", "That account no longer exists. Sign in, or create a new account.");
        return;
      }
    } catch {}
    authed = true;
    verifiedTotp().then((f) => { mfaOn = !!f; }).catch(() => {});
    const ok = await refresh();
    if (!user || mfaThen) return; // the authenticator-code screen has taken over
    if (!settings) {
      // Jobs or shifts already saved: the account was set up, only the name/currency row is missing.
      if (ok && (jobs.length || shifts.length)) showScreen("profileForm", "Almost done: confirm your name and currency. Your jobs and shifts are safe.");
      else if (ok) showScreen("profileForm");
      else showScreen("loadFailed");
      return;
    }
    // Accounts from before jobs existed: ask for the jobs once.
    if (ok && !jobs.length) { showScreen("jobsForm"); subscribe(); flush(); return; }
    if (!appOpen) openApp();
    subscribe();
    flush();
  }

  function clearLocal() {
    if (user) [cacheKey, outboxKey, failedKey, taxKey, goalKey, breakKey].forEach((k) => store.del(k()));
    store.del("punchcard.lastUser");
    sessionRun++; closeSafe();
    if (MONEY()) MONEY().stop();
    clearTimeout(retryT); retries = 0;
    hideToast();
    $("#print").textContent = "";
    cancelReminders();
    if (channel) { try { sb.removeChannel(channel); } catch {} channel = null; }
    user = null; settings = null; shifts = []; jobs = []; outbox = []; failed = []; authed = false; mfaOn = false;
    $("#failBar").hidden = true;
    unlockScreen();
  }

  // scope "global" ends the sessions on every device, not just this one.
  async function signOut(scope = "local") {
    if (DEMO) { location.href = location.pathname; return; }
    if (outbox.length && !confirm(`${outbox.length} change(s) haven't synced yet and will be lost if you sign out now. Sign out anyway?`)) return;
    if (scope === "global" && !confirm("Sign out on every device, including this one?")) return;
    const u = user;
    clearLocal();
    try { await sb.auth.signOut({ scope }); } catch {}
    showScreen("signInForm", scope === "global" ? "Signed out on every device." : "Signed out. Sign in to see your shifts on any device.");
    if (u) $("#signInForm").email.value = u.email;
  }
  $("#signOutBtn").addEventListener("click", () => signOut());
  document.querySelectorAll("[data-signout]").forEach((b) => b.addEventListener("click", () => signOut()));
  $("#topSignOutBtn").addEventListener("click", () => {
    if (settings && settings.active_start && !confirm("You're still clocked in. The timer keeps running while you're signed out. Sign out anyway?")) return;
    signOut();
  });
  $("#signOutAllBtn").addEventListener("click", () => signOut("global"));
  $("#retryBtn").addEventListener("click", () => location.reload());

  /* ---------------- app ---------------- */
  let bootT = 0;
  let lockOnOpen = false; // set when the app reopens a saved session (not right after typing a password)
  function openApp() {
    appOpen = true;
    if (lockOnOpen) { lockOnOpen = false; lockScreen(); }
    $("#lock").hidden = true;
    hideSplash();
    const app = $("#app");
    app.hidden = false;
    lastDay = ymd(new Date());
    $("#installTip").hidden = IS_APP || !(isIOS && !isStandalone && !store.get("punchcard.installTipSeen"));
    if (!calm()) {
      // Boot sequence: panels wipe in, the dial draws itself, the numbers count up from zero.
      app.classList.remove("boot"); void app.offsetWidth; app.classList.add("boot");
      clearTimeout(bootT);
      bootT = setTimeout(() => app.classList.remove("boot"), 2800);
      dialMonth = ""; dialSig = ""; listSig = ""; trendSig = ""; paySig = ""; earn = null; earnSig = "";
      ["#sumPay", "#sumHours", "#sumShifts", "#sumDays", "#sumOff", "#dcValue", "#npAmount"].forEach((s) => { const el = $(s); el._v = 0; el._key = null; });
      ["#monthTitle", "#dcLabel", "#clockStatus"].forEach((s) => { $(s)._s = null; });
      const needle = $("#dialNeedle");
      needle.style.transition = "none";
      needle.style.transform = "rotate(0deg)";
      void needle.getBoundingClientRect();
      needle.style.transition = "";
    }
    render();
    setSync(outbox.length ? (navigator.onLine ? "saving" : "offline") : (navigator.onLine ? "ok" : "offline"));
    clearInterval(tickTimer);
    tickTimer = setInterval(() => { if (!document.hidden) renderClock(); }, 1000);
    offerReminders();
    if (MONEY()) MONEY().start();
    openShortcut();
  }

  $("#installTipClose").addEventListener("click", () => { store.set("punchcard.installTipSeen", true); $("#installTip").hidden = true; });

  const byDate = (a, b) => (a.date + a.start).localeCompare(b.date + b.start);
  function monthShifts() {
    const prefix = `${view.getFullYear()}-${pad(view.getMonth() + 1)}`;
    return shifts.filter((s) => s.date.startsWith(prefix)).sort(byDate);
  }

  function render() {
    renderFailBar();
    if (!settings) return;
    renderMonth();
    renderClock();
    syncReminders();
  }

  function renderFailBar() {
    const bar = $("#failBar");
    if (!failed.length) { bar.hidden = true; return; }
    const n = failed.length;
    $("#failMsg").textContent = `${n} change${n === 1 ? "" : "s"} couldn't be saved (${failReason}). They're kept on this device. Try again, or discard them.`;
    bar.hidden = false;
  }
  $("#failRetry").addEventListener("click", () => {
    const ops = failed; failed = []; saveFailed();
    // Retrying goes through the normal queue, so the same rules (newest change wins) apply.
    queue(...ops);
  });
  $("#failDiscard").addEventListener("click", () => {
    const n = failed.length;
    if (!confirm(`Discard ${n} unsaved change${n === 1 ? "" : "s"}? They'll be removed from this device.`)) return;
    failed = []; saveFailed(); renderFailBar();
    refresh();
  });

  function shiftItem(s, showDate = true) {
    const dt = parseYmd(s.date);
    const li = document.createElement("li");
    li.className = "shift" + (showDate ? "" : " no-date");
    li.dataset.id = s.id;
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.innerHTML = `
      ${showDate ? `<div class="shift-date"><b>${dt.getDate()}</b><small>${esc(fmtDate(dt, { weekday: "short" }))}</small></div>` : ""}
      <div class="shift-mid">
        <div class="shift-job" hidden><i></i><span translate="no"></span></div>
        <div class="shift-time">${esc(s.start)} to ${esc(s.end)}${s.breakMin ? ` <small>(${Number(s.breakMin) || 0} min break)</small>` : ""}</div>
        <div class="shift-note" translate="no"></div>
      </div>
      <div class="shift-track" aria-hidden="true"><i></i><i></i></div>
      <div class="shift-pay"><b>${esc(money(shiftPay(s)))}</b><small>${hoursLabel(shiftHours(s))} h</small></div>`;
    $(".shift-note", li).textContent = s.note || "";
    // Where the shift lies in the day, from midnight to midnight. A night shift wraps round to the start.
    const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), a = mins(s.start), z = mins(s.end), over = z <= a, bars = li.querySelectorAll(".shift-track i");
    bars[0].style.left = `${a / 14.4}%`; bars[0].style.width = `${((over ? 1440 : z) - a) / 14.4}%`;
    bars[1].hidden = !over || !z; bars[1].style.width = `${z / 14.4}%`;
    const job = jobById(s.jobId);
    if (job) li.style.setProperty("--c", jobColor(job));
    if (job) {
      const tag = $(".shift-job", li);
      tag.hidden = false;
      $("span", tag).textContent = job.name;
      if (job.archived) tag.append(document.createTextNode(" (removed)"));
      tag.style.setProperty("--c", jobColor(job));
    }
    const open = () => { $("#dayDialog").close(); openShift(s); };
    li.addEventListener("click", open);
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    return li;
  }

  /* ---------------- motion helpers ---------------- */
  // Everything here moves only "transform" and "opacity", which the graphics chip does by itself, so the app
  // stays quick while things move. Nothing waits for an animation, and with "reduce motion" on, none run.
  const calmQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const calm = () => calmQuery.matches;
  const OUT = "cubic-bezier(.22, 1, .36, 1)", SPRING = "cubic-bezier(.34, 1.56, .64, 1)";
  function play(el, frames, opts = {}) {
    if (!el || !el.animate || calm() || document.hidden) return null;
    return el.animate(frames, { duration: 500, easing: OUT, ...opts });
  }
  // Let items come in one after another. Long lists stop at 14, so the last one never keeps you waiting.
  function stagger(items, { x = 0, y = 14, step = 35, delay = 0, duration = 460 } = {}) {
    [...items].slice(0, 14).forEach((el, i) => play(el,
      [{ opacity: 0, transform: x ? `translateX(${x}px)` : `translateY(${y}px)` }, { opacity: 1, transform: "none" }],
      { duration, delay: delay + i * step, fill: "backwards" }));
  }
  const shake = (el) => play(el, [0, -7, 6, -4, 3, 0].map((v) => ({ transform: `translateX(${v}px)` })), { duration: 380, easing: "ease-out" });
  // A short burst of sparks from the middle of an element, for the good moments.
  function burst(el, n = 22) {
    if (!el || calm() || document.hidden || !el.animate) return;
    const r = el.getBoundingClientRect(), box = document.createElement("div");
    box.className = "burst"; box.setAttribute("aria-hidden", "true");
    box.style.left = `${r.left + r.width / 2}px`; box.style.top = `${r.top + r.height / 2}px`;
    for (let i = 0; i < n; i++) {
      const s = document.createElement("i"), a = (i / n) * Math.PI * 2 + Math.random() * .4, d = 70 + Math.random() * 110;
      s.style.background = ["#E2BB55", "#FFFFFF", "#F7E8BE", "#8C8C8C"][i % 4];
      box.append(s);
      s.animate([{ transform: "translate(0, 0) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.9)`, opacity: 1, offset: .55 },
        { transform: `translate(${Math.cos(a) * d * 1.15}px, ${Math.sin(a) * d + 60}px) scale(.2)`, opacity: 0 }],
      { duration: 800 + Math.random() * 400, easing: "cubic-bezier(.15, .8, .4, 1)", fill: "forwards" });
    }
    document.body.append(box);
    setTimeout(() => box.remove(), 1300);
  }
  // A light tap you can feel, on phones that support it.
  const haptics = plugin("Haptics");
  function buzz(strong = false) {
    try {
      if (haptics) (strong ? haptics.notification({ type: "SUCCESS" }) : haptics.impact({ style: "LIGHT" })).catch(() => {});
      else if (navigator.vibrate) navigator.vibrate(strong ? [12, 50, 18] : 8);
    } catch {}
  }
  // A ripple from where you touched a button.
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest && e.target.closest(".btn, .pill, .chip, .glass-btn, .glass-pill, .dock a, .dock button, .bar, .ask-panel button");
    if (!b || b.disabled || calm()) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, s = document.createElement("span");
    s.className = "ripple"; s.setAttribute("aria-hidden", "true");
    s.style.width = s.style.height = `${d}px`;
    s.style.left = `${e.clientX - r.left - d / 2}px`; s.style.top = `${e.clientY - r.top - d / 2}px`;
    b.append(s);
    const a = play(s, [{ transform: "scale(0)", opacity: .28 }, { transform: "scale(1)", opacity: 0 }], { duration: 600 });
    if (a) a.onfinish = a.oncancel = () => s.remove(); else s.remove();
  }, { passive: true });
  function hideSplash() {
    const s = $("#splash");
    if (!s || s.hidden) return;
    const a = play(s, [{ opacity: 1 }, { opacity: 0, transform: "scale(1.04)" }], { duration: 320 });
    s.classList.add("gone"); // never in the way of a tap while it fades
    if (a) { a.onfinish = a.oncancel = () => { s.hidden = true; }; setTimeout(() => { s.hidden = true; }, 500); } else s.hidden = true;
  }
  // A running number: only the characters that changed roll in.
  function rollText(el, text) {
    if (el._roll === text) return;
    const same = el._roll && el._roll.length === text.length && el.children.length === text.length;
    if (!same) {
      el.textContent = "";
      for (const c of text) { const s = document.createElement("span"); s.className = "rc"; s.textContent = c; el.append(s); }
    } else {
      [...text].forEach((c, i) => {
        if (el._roll[i] === c) return;
        const s = el.children[i];
        s.textContent = c;
        play(s, [{ transform: "translateY(-45%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260 });
      });
    }
    el._roll = text;
    el.setAttribute("aria-label", text);
  }
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const intLabel = (n) => String(Math.round(n));

  // Roll a number from its last value to the new one, with a flash. Does nothing if it hasn't changed.
  function countTo(el, value, fmt, ms = 900) {
    const key = fmt(value);
    if (el._key === key) return;
    const from = typeof el._v === "number" ? el._v : 0;
    el._key = key; el._v = value;
    cancelAnimationFrame(el._raf); clearTimeout(el._ct);
    const done = () => (el.classList.contains("amount") ? splitAmount(el, key) : (el.textContent = key));
    if (calm() || from === value) { done(); return; }
    play(el, [{ transform: "translateY(6px)", opacity: .45 }, { transform: "none", opacity: 1 }], { duration: 450 });
    el._ct = setTimeout(() => { cancelAnimationFrame(el._raf); done(); }, ms + 150); // backup, as in scramble
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      if (t < 1) { el.textContent = fmt(from + (value - from) * easeOut(t)); el._raf = requestAnimationFrame(step); }
      else { clearTimeout(el._ct); done(); }
    };
    el._raf = requestAnimationFrame(step);
  }
  // "1.234,56 €" → "1.234" bright, ",56" quieter, " €" as is. Built from text nodes, never HTML.
  function splitAmount(el, text) {
    const m = /^(.*?)([.,]\d{2})(\D*)$/.exec(text);
    el.textContent = m ? m[1] : text;
    if (!m) return;
    const frac = document.createElement("span");
    frac.className = "frac"; frac.textContent = m[2];
    el.append(frac, document.createTextNode(m[3]));
  }
  // Plain text for a number slot that isn't counting (stops any roll in progress).
  function setText(el, text) {
    cancelAnimationFrame(el._raf); clearTimeout(el._ct);
    el._key = null;
    el.textContent = text;
  }
  // Set text only when it changed (keeps screen readers and the translator from re-reading it).
  function scramble(el, text, html = null) {
    const final = html == null ? text : html;
    if (el._s === final) return;
    el._s = final;
    if (html == null) el.textContent = text; else el.innerHTML = html;
  }


  /* ---------------- the dial: one segment per day ---------------- */
  const SVGNS = "http://www.w3.org/2000/svg";
  const C = 200, R_IN = 118, R_OUT = 172, R_NUM = 99, FULL_DAY_H = 10, TICKS = 120;
  const polar = (r, deg) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;
  };
  function wedge(r0, r1, a0, a1) {
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M${polar(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${polar(r1, a1)}L${polar(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${polar(r0, a0)}Z`;
  }
  const svgEl = (tag, attrs) => {
    const el = document.createElementNS(SVGNS, tag);
    // "--i" is set through the style API: the page's security policy blocks inline style attributes.
    for (const k in attrs) { if (k === "--i") el.style.setProperty(k, attrs[k]); else el.setAttribute(k, attrs[k]); }
    return el;
  };
  (function buildTicks() {
    const g = $("#dialTicks");
    for (let i = 0; i < TICKS; i++) {
      const deg = (i / TICKS) * 360, major = i % 10 === 0;
      const [x1, y1] = polar(major ? 182 : 186, deg).split(" "), [x2, y2] = polar(194, deg).split(" ");
      g.appendChild(svgEl("line", { x1, y1, x2, y2, class: "tick" + (major ? " major" : "") }));
    }
  })();

  let dialInfo = null;   // { days: [{ date, label, hrs, pay, count }], totalHrs, totalPay }
  let hoverDate = null;  // the day being pointed at, shown in the centre of the dial
  let dialMonth = "", tickFrac = -1;
  let enterT = 0;
  let dialSig = "";  // what the segments were last drawn from; unchanged data means no redraw (and no re-animation)
  let listSig = "";

  // Returns true when the month changed (the caller staggers the shift list in too).
  function renderDial(byDay, days, todayStr, totalHrs, totalPay) {
    const y = view.getFullYear(), m = view.getMonth();
    const g = $("#dialDays"), dial = $("#dial");
    const monthKey = `${y}-${m}`;
    const span = 360 / days, gap = 1.5;

    const info = { days: [], totalHrs, totalPay };
    for (let d = 1; d <= days; d++) {
      const date = `${y}-${pad(m + 1)}-${pad(d)}`;
      const list = byDay[date] || [];
      const hrs = list.reduce((a, s) => a + shiftHours(s), 0);
      const pay = list.reduce((a, s) => a + shiftPay(s), 0);
      const label = fmtDate(new Date(y, m, d), { weekday: "long", day: "numeric", month: "long" });
      // Hours per job that day, in your job order, so the segment can fill in one band per job.
      const parts = [];
      list.forEach((s) => {
        const job = jobById(s.jobId), key = job ? job.id : "";
        let p = parts.find((x) => x.key === key);
        if (!p) parts.push(p = { key, name: job ? job.name : "", color: job ? jobColor(job) : JOB_COLORS[0], sort: job ? job.sort : -1, hrs: 0 });
        p.hrs += shiftHours(s);
      });
      parts.sort((a, b) => a.sort - b.sort);
      info.days.push({ date, label, hrs, pay, count: list.length, parts });
    }
    dialInfo = info;
    const fresh = monthKey !== dialMonth;
    const sig = [monthKey, todayStr, settings.currency, ...info.days.filter((x) => x.count).map((x) => `${x.date}:${x.hrs}:${x.pay}:${x.count}:${x.parts.map((p) => p.color + p.hrs + p.name).join(",")}`)].join("|");

    if (fresh) { // sweep the days in once per month change, not on every sync
      dialMonth = monthKey;
      clearTimeout(enterT);
      dial.classList.toggle("enter", !calm()); // the new segments below pick it up
      enterT = setTimeout(() => dial.classList.remove("enter"), $("#app").classList.contains("boot") ? 2600 : 1300);
    }
    if (sig !== dialSig) {
      dialSig = sig;
      drawSegments(g, info, span, gap, todayStr);
    }
    lastPunched = null;

    // Ticks and needle show how far through the month you are.
    const now = new Date(), current = y === now.getFullYear() && m === now.getMonth();
    const frac = current ? (now.getDate() - 0.5) / days : view < startOfMonth(now) ? 1 : 0;
    if (frac !== tickFrac) {
      tickFrac = frac;
      [...$("#dialTicks").children].forEach((t, i) => t.classList.toggle("on", i / TICKS < frac));
    }
    dial.classList.toggle("away", !current);
    if (current) $("#dialNeedle").style.transform = `rotate(${(now.getDate() - 0.5) * span}deg)`;
    renderCenter();
    drawPays();
    return fresh;
  }

  // A gold dot outside the ring on every day you're paid.
  let payDates = [], paySig = "";
  function drawPays() {
    if (!dialInfo) return;
    const n = dialInfo.days.length, month = dialInfo.days[0].date.slice(0, 7), on = [...new Set(payDates)].filter((d) => d.startsWith(month)), sig = month + on.join();
    if (sig === paySig) return;
    paySig = sig;
    const g = $("#dialPays");
    g.textContent = "";
    on.forEach((d) => {
      const [cx, cy] = polar(188, (Number(d.slice(8)) - .5) * 360 / n).split(" "), c = svgEl("circle", { class: "pay-dot", cx, cy, r: 7 });
      g.append(c);
      play(c, [{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 600, easing: SPRING });
    });
  }

  function drawSegments(g, info, span, gap, todayStr) {
    g.textContent = "";
    hoverDate = null;
    info.days.forEach(({ date, label, hrs, pay, count, parts }, i) => {
      const d = i + 1, wd = parseYmd(date).getDay();
      const a0 = (d - 1) * span + gap, a1 = d * span - gap, mid = (a0 + a1) / 2;
      const byJob = parts.length > 1 ? ` (${parts.map((p) => `${p.name || "no job"} ${hoursLabel(p.hrs)}`).join(", ")})` : parts[0] && parts[0].name ? ` at ${parts[0].name}` : "";
      const seg = svgEl("g", {
        class: ["seg", count && "worked", count > 1 && "multi", date === todayStr && "today",
          date > todayStr && "future", (wd === 0 || wd === 6) && "weekend", date === lastPunched && "punched"].filter(Boolean).join(" "),
        role: "button", tabindex: "0", "data-date": date, "--i": d,
        "aria-label": count ? `${label}: worked ${hoursLabel(hrs)} hours${byJob}, ${money(pay)}` : `${label}: not worked. Log a shift`,
      });
      seg.appendChild(svgEl("path", { class: "base", d: wedge(R_IN + 2, R_OUT - 2, a0, a1) }));
      if (count) {
        // One band per job, stacked outwards; the whole fill still grows with the day's total hours.
        const from = R_IN + 2, total = Math.max(0.16, Math.min(1, hrs / FULL_DAY_H)) * (R_OUT - R_IN - 4);
        let r0 = from;
        parts.forEach((p, k) => {
          const r1 = k === parts.length - 1 ? from + total : r0 + total * (hrs ? p.hrs / hrs : 1 / parts.length);
          const band = svgEl("path", { class: "fill", d: wedge(r0 + (k ? 3 : 0), Math.max(r1, r0 + 4), a0, a1) });
          band.style.fill = band.style.stroke = p.color;
          seg.appendChild(band);
          r0 = r1;
        });
      }
      const [tx, ty] = polar(R_NUM, mid).split(" ");
      const num = svgEl("text", { class: "num", x: tx, y: ty });
      num.textContent = d;
      seg.appendChild(num);
      g.appendChild(seg);
    });
  }

  function openDate(date) {
    shifts.some((s) => s.date === date) ? openDay(date) : openShift(null, { date });
  }
  const segOf = (e) => e.target.closest && e.target.closest(".seg");
  $("#dialDays").addEventListener("click", (e) => { const s = segOf(e); if (s) openDate(s.dataset.date); });
  $("#dialDays").addEventListener("keydown", (e) => {
    const s = segOf(e);
    if (s && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDate(s.dataset.date); }
  });
  const point = (e) => { const s = segOf(e); hoverDate = s ? s.dataset.date : null; renderCenter(); };
  $("#dialDays").addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") point(e); });
  $("#dialDays").addEventListener("pointerleave", () => { hoverDate = null; renderCenter(); });
  $("#dialDays").addEventListener("focusin", point);
  $("#dialDays").addEventListener("focusout", () => { hoverDate = null; renderCenter(); });

  const timerText = (secs) => `${Math.floor(secs / 3600)}:${pad(Math.floor(secs / 60) % 60)}:${pad(secs % 60)}`;
  const clockTime = (d) => fmtDate(d, { hour: "numeric", minute: "2-digit" });
  function renderCenter() {
    if (!dialInfo || !settings) return;
    const label = $("#dcLabel"), value = $("#dcValue"), sub = $("#dcSub");
    const day = hoverDate && dialInfo.days.find((x) => x.date === hoverDate);
    if (day) {
      const dt = parseYmd(day.date);
      scramble(label, fmtDate(dt, { weekday: "short", day: "numeric", month: "short" }));
      setText(value, day.count ? `${hoursLabel(day.hrs)}h` : "Off");
      scramble(sub, day.count ? (day.parts.length > 1 ? `${money(day.pay)}, ${day.parts.length} jobs` : money(day.pay)) : "tap to log");
    } else { // the running time is in the clock beside it, so the dial keeps showing the month
      scramble(label, fmtDate(view, { month: "long" }));
      countTo(value, dialInfo.totalHrs, hoursLabel);
      scramble(sub, "hours worked");
    }
    $("#dial").classList.toggle("on", !day && !!settings.active_start);
  }

  function renderMonth() {
    const y = view.getFullYear(), m = view.getMonth();
    const monthName = fmtDate(view, { month: "long" });
    scramble($("#monthTitle"), `${monthName} ${y}`, `${esc(monthName)} <span class="yr">${y}</span>`);
    $("#logMonth").textContent = `${monthName} ${y}`;

    const list = monthShifts();
    const byDay = {};
    list.forEach((s) => { (byDay[s.date] ||= []).push(s); });
    const days = new Date(y, m + 1, 0).getDate();
    const todayStr = ymd(new Date());
    const totalHrs = list.reduce((a, s) => a + shiftHours(s), 0);
    const totalPay = list.reduce((a, s) => a + shiftPay(s), 0);
    const fresh = renderDial(byDay, days, todayStr, totalHrs, totalPay);

    const now = new Date();
    let elapsed;
    if (y === now.getFullYear() && m === now.getMonth()) elapsed = now.getDate();
    else elapsed = view < startOfMonth(now) ? days : 0;
    const workedSoFar = Object.keys(byDay).filter((dt) => dt <= todayStr).length;
    countTo($("#sumPay"), totalPay, money, 1100);
    countTo($("#sumHours"), totalHrs, hoursLabel);
    countTo($("#sumShifts"), list.length, intLabel, 700);
    countTo($("#sumDays"), Object.keys(byDay).length, intLabel, 700);
    countTo($("#sumOff"), Math.max(0, elapsed - workedSoFar), intLabel, 700);
    renderGoal(totalPay);
    renderByJob(list);
    renderHello();
    renderEarn();
    renderTrend();
    // Paydays need the tax calculation: let the month show first.
    clearTimeout(payT);
    payT = setTimeout(renderPaydays, 0);

    // A new month: show the dial and totals first, and fill in the list right after.
    clearTimeout(listT);
    if (fresh) listT = setTimeout(() => { if (settings) drawList(monthShifts(), true); }, 0);
    else drawList(list, false);

    if ($("#dayDialog").open) fillDay($("#dayDialog").dataset.date);
  }

  let listT = 0;
  const LIST_MAX = 8;
  let listJob = "", listAll = false, tabSig = "";
  function drawTabs(list) {
    const ids = [...new Set(list.map((s) => (jobById(s.jobId) || {}).id || ""))], box = $("#shiftTabs");
    if (listJob && !ids.includes(listJob)) listJob = "";
    box.hidden = ids.length < 2;
    const sig = JSON.stringify([LANG, listJob, ids.map((id) => [id, (jobById(id) || {}).name, (jobById(id) || {}).color])]);
    if (sig === tabSig) return;
    tabSig = sig; box.textContent = "";
    const tab = (id, name, color) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.setAttribute("role", "radio"); b.dataset.job = id; b.setAttribute("aria-checked", String(id === listJob));
      if (color) { b.append(document.createElement("i")); b.style.setProperty("--c", color); b.setAttribute("translate", "no"); }
      b.append(document.createTextNode(name));
      b.addEventListener("click", () => { listJob = id; listAll = false; tabSig = ""; buzz(); drawList(monthShifts(), false); stagger($("#shiftList").children); $(`#shiftTabs [data-job="${CSS.escape(id)}"]`).focus(); });
      box.append(b);
    };
    tab("", "All jobs", "");
    jobs.filter((j) => ids.includes(j.id)).forEach((j) => tab(j.id, j.name, jobColor(j)));
  }
  $("#shiftTabs").addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = [...$("#shiftTabs").children], at = all.indexOf(e.target);
    if (!step || at < 0) return;
    e.preventDefault(); e.stopPropagation(); // the arrow keys also change the month
    all[(at + step + all.length) % all.length].click();
  });
  $("#shiftMore").addEventListener("click", () => { listAll = !listAll; drawList(monthShifts(), false); if (!listAll) $("#shifts").scrollIntoView({ block: "start" }); });

  function drawList(list, fresh) {
    if (fresh) { listJob = ""; listAll = false; }
    drawTabs(list);
    if (listJob) list = list.filter((s) => s.jobId === listJob);
    scramble($("#shiftSum"), list.length ? `${list.length === 1 ? "1 shift" : `${list.length} shifts`}, ${hoursLabel(list.reduce((a, s) => a + shiftHours(s), 0))} h, ${money(list.reduce((a, s) => a + shiftPay(s), 0))}` : "");
    const newest = list.slice().reverse();
    if (lastSavedId && newest.findIndex((s) => s.id === lastSavedId) >= LIST_MAX) listAll = true; // never hide the one you just saved
    const more = $("#shiftMore");
    more.hidden = list.length <= LIST_MAX;
    scramble(more, listAll ? "Show fewer" : `Show all ${list.length} shifts`);
    more.setAttribute("aria-expanded", String(listAll));
    // Only rebuild the list when its contents changed, so a background sync doesn't make it flicker.
    const sig = settings.currency + listAll + listJob + JSON.stringify(list.map((s) => [s.id, s.jobId, s.date, s.start, s.end, s.breakMin, s.rate, s.note]))
      + jobs.map((j) => j.id + j.name + j.color + j.archived).join();
    const ol = $("#shiftList");
    if (sig !== listSig || fresh) {
      listSig = sig;
      ol.innerHTML = "";
      $("#emptyLog").hidden = list.length > 0; $("#trackScale").hidden = !list.length;
      (listAll ? newest : newest.slice(0, LIST_MAX)).forEach((s, i) => { const li = shiftItem(s); li.style.setProperty("--i", i); ol.appendChild(li); }); // newest first
      if (fresh) stagger(ol.children, { delay: 80 });
      else if (lastSavedId) {
        const li = ol.querySelector(`[data-id="${CSS.escape(lastSavedId)}"]`);
        play(li, [{ transform: "scale(.9)", opacity: 0 }, { transform: "scale(1.02)", opacity: 1, offset: .6 }, { transform: "none", opacity: 1 }], { duration: 560 });
      }
      lastSavedId = null;
    }
  }

  // Pay for each job this month, as glass bubbles on the dial card: the bigger the share, the bigger
  // the bubble. Each bubble is plain text (name, share, amount), so screen readers read it as written.
  function renderByJob(list) {
    const box = $("#byJob");
    const rows = new Map();
    activeJobs().forEach((j) => rows.set(j.id, { job: j, hrs: 0, pay: 0, n: 0 }));
    list.forEach((s) => {
      const j = jobById(s.jobId), key = j ? j.id : "";
      if (!rows.has(key)) rows.set(key, { job: j, hrs: 0, pay: 0, n: 0 });
      const r = rows.get(key);
      r.hrs += shiftHours(s); r.pay += shiftPay(s); r.n++;
    });
    const shown = [...rows.values()].filter((r) => r.n).sort((a, b) => b.pay - a.pay);
    const total = shown.reduce((a, r) => a + r.pay, 0);
    const sig = JSON.stringify([LANG, settings.currency, shown.map((r) => [r.job ? r.job.id : "", r.job && r.job.name, r.job && r.job.color, Math.round(r.pay * 100)])]);
    if (box._sig === sig) return;
    box._sig = sig;
    box.textContent = "";
    box.hidden = shown.length < 2 || total <= 0;
    if (box.hidden) return;
    box.setAttribute("aria-label", "Pay by job this month");
    box.setAttribute("role", "list");
    shown.forEach((r, i) => {
      const share = r.pay / total;
      const b = document.createElement("div");
      b.className = "bubble"; b.setAttribute("role", "listitem");
      b.style.setProperty("--c", r.job ? jobColor(r.job) : "var(--ins)");
      b.style.setProperty("--p", String(Math.round(share * 100)));
      b.style.setProperty("--i", String(i));
      b.style.setProperty("--s", `${Math.round(92 + 70 * Math.sqrt(share))}px`);
      const name = document.createElement("span"); name.className = "b-name"; name.setAttribute("translate", "no");
      name.textContent = r.job ? r.job.name : "No job";
      const part = document.createElement("span"); part.className = "b-pct";
      part.textContent = pct(share);
      const pay = document.createElement("span"); pay.className = "b-pay"; pay.textContent = money(r.pay);
      b.append(name, part, pay);
      box.appendChild(b);
    });
  }

  // A row of job chips you tap to choose one (works like radio buttons). Hidden with only one job.
  function renderJobPick(box, selectedId, onPick, extra = null) {
    const list = activeJobs();
    if (extra && !list.some((j) => j.id === extra.id)) list.push(extra); // an archived job on an old shift
    if (!list.some((j) => j.id === selectedId)) selectedId = (list[0] || {}).id || null;
    box.textContent = "";
    box.hidden = list.length < 2;
    const pick = (id, focus) => {
      box.dataset.value = id || "";
      [...box.children].forEach((c) => { const on = c.dataset.id === id; c.setAttribute("aria-checked", String(on)); c.tabIndex = on ? 0 : -1; if (on && focus) c.focus(); });
    };
    list.forEach((j) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.dataset.id = j.id;
      b.setAttribute("role", "radio");
      b.innerHTML = '<i></i><span translate="no"></span>';
      $("span", b).textContent = j.name;
      b.style.setProperty("--c", jobColor(j));
      b.addEventListener("click", () => { pick(j.id); if (onPick) onPick(j); });
      b.addEventListener("keydown", (e) => { // arrow keys move between chips, like a radio group
        const i = list.indexOf(j), d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!d) return;
        e.preventDefault(); e.stopPropagation();
        const next = list[(i + d + list.length) % list.length];
        pick(next.id, true); if (onPick) onPick(next);
      });
      box.appendChild(b);
    });
    pick(selectedId);
    return selectedId;
  }

  let clockPickSig = "", lastDay = "";
  function renderClock() {
    if (!settings) return;
    // Past midnight: move "today" on, and the month too if you were looking at the current one.
    const day = ymd(new Date());
    if (lastDay && day !== lastDay) {
      const wasNow = ymd(view).slice(0, 7) === lastDay.slice(0, 7);
      lastDay = day;
      if (wasNow) view = startOfMonth(new Date());
      renderMonth();
    }
    const box = $("#clock"), btn = $("#clockBtn"), timer = $("#clockTimer"), status = $("#clockStatus");
    const pickBox = $("#clockJobs");
    if (settings.active_start) {
      const start = new Date(settings.active_start);
      const secs = Math.max(0, Math.floor((Date.now() - start) / 1000));
      const sameDay = ymd(start) === ymd(new Date());
      const t = clockTime(start), pause = breakNow();
      const job = jobById(settings.active_job_id), at = job ? ` at ${job.name}` : "";
      box.classList.add("on");
      box.style.setProperty("--c", job ? jobColor(job) : "var(--accent)");
      box.classList.toggle("paused", !!pause.since);
      scramble(status, pause.since ? `On break since ${clockTime(new Date(pause.since))}`
        : sameDay ? `On shift${at} since ${t}` : `On shift${at} since ${fmtDate(start, { weekday: "short", day: "numeric", month: "short" })}, ${t}`);
      timer.hidden = false;
      rollText(timer, timerText(secs));
      const earned = $("#clockEarned"), rate = job ? job.rate : settings.rate;
      earned.hidden = !(rate > 0);
      if (rate > 0) rollText($("#clockEarnedSum"), money(liveHours() * rate));
      const mins = Math.floor(pause.ms / 60000);
      scramble($("#breakBtn span"), pause.since ? "End break" : "Start break");
      $("#breakBtn").hidden = false;
      $("#breakSum").hidden = mins < 1;
      scramble($("#breakSum"), `${mins} min break`);
      scramble(btn, "Clock out");
      pickBox.hidden = true; clockPickSig = "";
    } else {
      box.classList.remove("on", "paused");
      $("#clockEarned").hidden = $("#breakBtn").hidden = $("#breakSum").hidden = true;
      const multi = activeJobs().length > 1;
      scramble(status, multi ? `You're off the clock${settings.name ? `, ${settings.name}` : ""}. Clock in to:` : `You're off the clock${settings.name ? `, ${settings.name}` : ""}.`);
      timer.hidden = true;
      scramble(btn, "Clock in");
      // Only rebuild the chips when the jobs change (this runs every second).
      const sig = activeJobs().map((j) => `${j.id}:${j.name}:${j.color}`).join("|");
      if (sig !== clockPickSig) {
        clockPickSig = sig;
        renderJobPick(pickBox, pickBox.dataset.value || defaultJobId(), (j) => store.set(lastJobKey(), j.id));
      }
    }
    if (!!settings.active_start !== $("#dial").classList.contains("on")) renderCenter();
    // A dot on the app icon while you're on the clock (installed app, where the system supports it).
    const on = !!settings.active_start;
    if (on !== badgeOn && navigator.setAppBadge) { badgeOn = on; (on ? navigator.setAppBadge() : navigator.clearAppBadge()).catch(() => {}); }
  }
  let badgeOn = null;

  /* ----- breaks ----- */
  // Timed on this device while you're clocked in, and filled in for you when you clock out.
  // Tied to the clock-in it belongs to, so an old break can never count towards a new shift.
  const breakKey = () => `punchcard.break.${user.id}`;
  function breakNow() {
    const b = user && settings && settings.active_start ? store.get(breakKey()) : null;
    if (!b || b.shift !== Date.parse(settings.active_start)) return { since: null, ms: 0, done: 0 };
    return { since: b.since || null, done: b.done || 0, ms: (b.done || 0) + (b.since ? Math.max(0, Date.now() - b.since) : 0) };
  }
  // Hours on the clock so far, without breaks.
  const liveHours = (now = Date.now()) => Math.max(0, now - Date.parse(settings.active_start) - breakNow().ms) / 3600000;
  $("#breakBtn").addEventListener("click", () => {
    if (!settings || !settings.active_start) return;
    const b = breakNow(), shift = Date.parse(settings.active_start);
    store.set(breakKey(), b.since ? { shift, since: null, done: b.ms } : { shift, since: Date.now(), done: b.done });
    buzz();
    renderClock();
    toast(b.since ? "Break over. It's taken off your hours when you clock out." : "Enjoy your break. It's timed on this device.");
  });

  const setActive = (iso, jobId = null) => queue({ table: "settings", op: "upsert", row: settingsPatch({ active_start: iso, active_job_id: iso ? jobId : null }) });

  $("#clockBtn").addEventListener("click", () => {
    if (!settings.active_start) {
      const jobId = $("#clockJobs").dataset.value || defaultJobId();
      const job = jobById(jobId);
      if (jobId) store.set(lastJobKey(), jobId);
      setActive(new Date().toISOString(), jobId);
      buzz(true);
      play($("#clock"), [{ transform: "scale(1)" }, { transform: "scale(1.035)" }, { transform: "scale(1)" }], { duration: 520, easing: SPRING });
      burst($("#clockBtn"), 16);
      toast(`Clocked in${job && activeJobs().length > 1 ? ` at ${job.name}` : ""}. The timer shows on all your devices.`);
    } else {
      const start = new Date(settings.active_start), end = new Date();
      openShift(null, { date: ymd(start), start: hm(start), end: hm(end), jobId: settings.active_job_id, breakMin: Math.round(breakNow().ms / 60000) }, true);
    }
  });

  /* ---------------- day dialog ---------------- */
  const dayDialog = $("#dayDialog");
  function fillDay(date) {
    const list = shifts.filter((s) => s.date === date).sort(byDate);
    if (!list.length) { dayDialog.close(); return; }
    $("#dayTitle").textContent = fmtDate(parseYmd(date), { weekday: "long", day: "numeric", month: "long" });
    const ol = $("#dayList");
    ol.innerHTML = "";
    list.forEach((s) => ol.appendChild(shiftItem(s, false)));
    const hrs = list.reduce((a, s) => a + shiftHours(s), 0), pay = list.reduce((a, s) => a + shiftPay(s), 0);
    $("#dayTotal").textContent = `${hoursLabel(hrs)} h worked, ${money(pay)}`;
  }
  function openDay(date) {
    dayDialog.dataset.date = date;
    fillDay(date);
    dayDialog.showModal();
  }
  $("#dayAddBtn").addEventListener("click", () => {
    const date = dayDialog.dataset.date;
    const last = shifts.filter((s) => s.date === date).sort(byDate).pop();
    dayDialog.close();
    // A second shift that day is most likely at your other job: suggest the next one.
    const list = activeJobs(), i = last ? list.findIndex((j) => j.id === last.jobId) : -1;
    const jobId = i >= 0 && list.length > 1 ? list[(i + 1) % list.length].id : undefined;
    openShift(null, last ? { date, start: last.end, end: last.end, jobId } : { date });
  });

  /* ---------------- shift dialog ---------------- */
  const shiftDialog = $("#shiftDialog");
  const shiftForm = $("#shiftForm");

  function openShift(shift, draft = {}, clockOut = false) {
    editing = shift ? { id: shift.id } : clockOut ? { clockOut: true } : null;
    const jobId0 = shift ? shift.jobId : (jobById(draft.jobId) ? draft.jobId : defaultJobId());
    const job0 = jobById(jobId0);
    const s = shift || { date: ymd(new Date()), start: "09:00", end: "17:00", breakMin: 0, rate: job0 ? job0.rate : settings.rate, note: "", ...draft };
    // Picking a job fills in its pay (you can still change it for this one shift).
    renderJobPick($("#shiftJobs"), jobId0, (j) => { shiftForm.rate.value = j.rate; updatePreview(); }, shift && job0 && job0.archived ? job0 : null);
    shiftForm.date.value = s.date;
    shiftForm.start.value = s.start;
    shiftForm.end.value = s.end;
    shiftForm.breakMin.value = s.breakMin || 0;
    shiftForm.rate.value = s.rate;
    shiftForm.note.value = s.note || "";
    $("#shiftError").textContent = "";
    $("#shiftDialogTitle").textContent = shift ? "Edit shift" : clockOut ? "Clock out" : "Log a shift";
    const del = $("#deleteShiftBtn");
    del.hidden = !shift && !clockOut;
    del.textContent = clockOut ? "Discard" : "Delete";
    $("#repeatShiftBtn").hidden = !shift;
    renderQuickPicks(!shift && !clockOut && !draft.start);
    $("button[type=submit]", shiftForm).textContent = clockOut ? "Clock out" : "Save shift";
    updatePreview();
    shiftDialog.showModal();
  }

  function readShiftForm() {
    return {
      jobId: $("#shiftJobs").dataset.value || null,
      date: shiftForm.date.value,
      start: shiftForm.start.value,
      end: shiftForm.end.value,
      breakMin: Math.min(1440, Math.max(0, Math.round(Number(shiftForm.breakMin.value) || 0))),
      rate: clampRate(shiftForm.rate.value),
      note: shiftForm.note.value.trim().slice(0, 200),
    };
  }

  // Start and end as minutes since 1970, so shifts on different days can be compared.
  function absSpan(x) {
    const [y, m, d] = x.date.split("-").map(Number), day = Date.UTC(y, m - 1, d) / 60000;
    const a = toMin(x.start); let b = toMin(x.end); if (b <= a) b += 1440;
    return [day + a, day + b];
  }

  /* ----- German working time rules (Arbeitszeitgesetz) ----- */
  // Friendly hints, never a block: breaks (§ 4), the 10-hour day (§ 3) and 11 hours of rest (§ 5).
  function lawHint(s) {
    if (!s.date || !s.start || !s.end) return null;
    const mins = shiftMinutes(s), need = mins > 540 ? 45 : mins > 360 ? 30 : 0;
    if (need && s.breakMin < need) return { text: `More than ${need === 45 ? 9 : 6} hours of work needs a break of at least ${need} minutes (§ 4 ArbZG).`, need };
    if (mins > 600) return { text: "The law allows at most 10 hours of work a day (§ 3 ArbZG)." };
    const [a0, a1] = absSpan(s);
    const close = shifts.some((o) => {
      if (o.date === s.date || (editing && editing.id === o.id)) return false;
      const [b0, b1] = absSpan(o), gap = b0 >= a1 ? b0 - a1 : a0 >= b1 ? a0 - b1 : -1;
      return gap >= 0 && gap < 660;
    });
    return close ? { text: "Less than 11 hours of rest between two working days. The law usually asks for 11 (§ 5 ArbZG)." } : null;
  }
  function showLaw(s) {
    const box = $("#lawHint"), h = taxProfile().german ? lawHint(s) : null, was = box.hidden;
    box.hidden = !h;
    if (!h) return;
    $("#lawText").textContent = h.text;
    $("#lawFix").hidden = !h.need;
    if (h.need) { $("#lawFix").textContent = `Add a ${h.need} min break`; $("#lawFix").dataset.need = h.need; }
    if (was) play(box, [{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 300 });
  }
  $("#lawFix").addEventListener("click", () => { shiftForm.breakMin.value = $("#lawFix").dataset.need; buzz(); updatePreview(); });

  /* ----- your usual shifts, one tap to fill in ----- */
  function renderQuickPicks(show) {
    const box = $("#shiftQuick"), row = $("#shiftQuickBox"), since = ymd(new Date(Date.now() - 120 * 86400000));
    const seen = new Map();
    if (show) shifts.forEach((s) => {
      const j = jobById(s.jobId);
      if (s.date < since || (j && j.archived)) return;
      const k = [s.jobId, s.start, s.end, s.breakMin].join("|"), v = seen.get(k) || { s, n: 0 };
      v.n++; seen.set(k, v);
    });
    const top = [...seen.values()].filter((v) => v.n > 1).sort((a, b) => b.n - a.n).slice(0, 3);
    row.hidden = !top.length;
    box.textContent = "";
    top.forEach(({ s }) => {
      const b = document.createElement("button"), j = jobById(s.jobId);
      b.type = "button"; b.className = "chip"; b.setAttribute("translate", "no");
      b.innerHTML = "<i></i><span></span>";
      b.style.setProperty("--c", j ? jobColor(j) : "var(--accent)");
      $("span", b).textContent = `${s.start}–${s.end}${j && activeJobs().length > 1 ? ` ${j.name}` : ""}`;
      b.addEventListener("click", () => {
        shiftForm.start.value = s.start; shiftForm.end.value = s.end; shiftForm.breakMin.value = s.breakMin;
        const chip = j && [...$("#shiftJobs").children].find((c) => c.dataset.id === j.id);
        if (chip) chip.click(); // also fills in the job's current pay
        updatePreview(); buzz();
        play($("#shiftPreview"), [{ transform: "scale(.94)", opacity: .3 }, { transform: "none", opacity: 1 }], { duration: 380 });
      });
      box.append(b);
    });
  }
  $("#repeatShiftBtn").addEventListener("click", () => {
    const s = editing && shifts.find((x) => x.id === editing.id);
    if (!s) return;
    const j = jobById(s.jobId);
    shiftDialog.close();
    openShift(null, { start: s.start, end: s.end, breakMin: s.breakMin, note: s.note, jobId: j && !j.archived ? s.jobId : undefined });
    $("#shiftDialogTitle").textContent = "Repeat this shift";
  });

  function updatePreview() {
    const s = readShiftForm();
    const warn = $("#shiftWarn");
    $("#shiftError").textContent = "";
    showLaw(s);
    if (!s.start || !s.end) { $("#shiftPreview").textContent = "Add a start and end time."; warn.hidden = true; return; }
    const overnight = toMin(s.end) < toMin(s.start) ? " (ends next day)" : "";
    $("#shiftPreview").textContent = `${durationLabel(shiftMinutes(s))} worked, ${money(shiftPay(s))}${overnight}`;

    let msg = "";
    if (editing && editing.clockOut && settings.active_start) {
      const realMins = Math.floor((Date.now() - new Date(settings.active_start)) / 60000);
      if (realMins >= LONG_SHIFT_H * 60) msg = `You've been clocked in for ${durationLabel(realMins)}. If you forgot to clock out, set the real end time before saving.`;
    }
    if (!msg && shiftMinutes(s) >= LONG_SHIFT_H * 60) msg = `That's a ${durationLabel(shiftMinutes(s))} shift. Check the start and end times.`;
    if (!msg && s.breakMin && s.breakMin >= grossMinutes(s)) msg = "The break is as long as the whole shift.";
    if (!msg && s.date) {
      // Warn if this shift overlaps another one, including a night shift that runs into the next day.
      const [a0, a1] = absSpan(s);
      const clash = shifts.find((o) => { if (editing && editing.id === o.id) return false; const [b0, b1] = absSpan(o); return a0 < b1 && b0 < a1; });
      if (clash) {
        const cj = jobById(clash.jobId), name = cj ? `${cj.name} ` : "";
        msg = clash.date === s.date ? `This overlaps your ${name}shift from ${clash.start} to ${clash.end} that day. Check the times.`
          : `This overlaps your ${name}shift from ${clash.start} to ${clash.end} on ${fmtDate(parseYmd(clash.date), { weekday: "short", day: "numeric", month: "short" })}. Check the times.`;
      }
    }
    warn.textContent = msg;
    warn.hidden = !msg;
  }
  shiftForm.addEventListener("input", updatePreview);
  shiftForm.addEventListener("change", updatePreview);

  shiftForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const s = { id: editing && editing.id ? editing.id : uuid(), ...readShiftForm() };
    if (!s.date || !s.start || !s.end) { $("#shiftError").textContent = "Add a date, start time and end time."; return; }
    if (s.date < "2000-01-01" || s.date > "2100-12-31") { $("#shiftError").textContent = "Pick a date between the years 2000 and 2100."; return; }
    if (shiftMinutes(s) === 0) {
      $("#shiftError").textContent = editing && editing.clockOut
        ? "Less than a minute on the clock, so there's nothing to save. Set the real times, or tap Discard."
        : "This shift has no paid time. Check the start, end and break.";
      return;
    }
    const ops = [{ table: "shifts", op: "upsert", row: toRow(s) }];
    const clockingOut = editing && editing.clockOut;
    if (clockingOut) ops.push({ table: "settings", op: "upsert", row: settingsPatch({ active_start: null, active_job_id: null }) });
    if (s.jobId) store.set(lastJobKey(), s.jobId);
    lastPunched = s.date; lastSavedId = s.id;
    if (clockingOut) store.del(breakKey());
    view = startOfMonth(parseYmd(s.date));
    const job = jobById(s.jobId), at = job && jobs.length > 1 ? ` at ${job.name}` : "";
    const msg = clockingOut ? `Clocked out. Shift${at} saved.` : editing ? `Shift${at} updated.` : `Shift${at} saved.`;
    shiftDialog.close();
    buzz(true);
    queue(...ops);
    if (clockingOut) burst($("#clock"), 30);
    toast(`${msg} ${hoursLabel(shiftHours(s))} h, ${money(shiftPay(s))}.`);
  });

  $("#deleteShiftBtn").addEventListener("click", () => {
    if (editing && editing.clockOut) {
      if (!confirm("Discard this clock-in? No shift will be saved.")) return;
      shiftDialog.close();
      store.del(breakKey());
      setActive(null);
      toast("Clock-in discarded.");
      return;
    }
    const gone = shifts.find((s) => s.id === editing.id), uid = user.id;
    shiftDialog.close();
    if (!gone) return;
    foldAway(gone.id, () => queue({ table: "shifts", op: "delete", id: gone.id }));
    toast("Shift deleted.", { label: "Undo", run: () => {
      if (!user || user.id !== uid) return;
      lastSavedId = gone.id;
      queue({ table: "shifts", op: "upsert", row: toRow(gone) });
    } });
  });

  // The row folds away after the change is made: the change itself never waits for it.
  function foldAway(id, change) {
    const ol = $("#shiftList"), li = ol.querySelector(`[data-id="${CSS.escape(id)}"]`);
    const at = li ? [...ol.children].indexOf(li) : -1, h = li ? li.offsetHeight : 0, ghost = li && li.cloneNode(true);
    change();
    if (!ghost || calm() || document.hidden) return;
    ghost.classList.add("ghost"); ghost.removeAttribute("tabindex"); ghost.removeAttribute("data-id"); ghost.inert = true;
    ol.insertBefore(ghost, ol.children[at] || null);
    ghost.animate([{ height: `${h}px`, opacity: 1, transform: "none" }, { height: "0px", opacity: 0, paddingTop: 0, paddingBottom: 0, transform: "translateX(-40px)" }], { duration: 300, easing: OUT });
    setTimeout(() => ghost.remove(), 290);
  }

  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  // Tap the dimmed area around a dialog to close it.
  document.querySelectorAll("dialog").forEach((d) => d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  }));

  // On a phone a sheet follows your finger: pull it down by its handle or its title to close it, let go early and it comes back.
  const phone = matchMedia("(max-width: 560px)");
  document.querySelectorAll("dialog.sheet").forEach((d) => {
    const grab = document.createElement("span"); grab.className = "grab"; grab.setAttribute("aria-hidden", "true"); d.prepend(grab);
    let from = null, t0 = 0, dy = 0;
    const down = (e) => { if (!phone.matches || e.button || from !== null || e.target.closest("button, a, input")) return; from = e.clientY; t0 = e.timeStamp; dy = 0; e.currentTarget.setPointerCapture(e.pointerId); };
    const move = (e) => { if (from === null) return; dy = Math.max(0, e.clientY - from); d.classList.toggle("held", true); d.style.transform = `translateY(${dy}px)`; };
    const up = (e) => {
      if (from === null) return;
      const flick = dy > 24 && dy / Math.max(1, e.timeStamp - t0) > .5;
      from = null; d.classList.remove("held"); d.style.transform = ""; // the stylesheet carries it on from here
      if (e.type === "pointerup" && (dy > 110 || flick)) { buzz(); d.close(); }
    };
    [grab, d.querySelector("h3").closest(".ask-head, .inv-head") || d.querySelector("h3")].forEach((h) => {
      h.classList.add("pull");
      h.addEventListener("pointerdown", down); h.addEventListener("pointermove", move); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
    });
  });

  /* ---------------- navigation ---------------- */
  // The month slides in from the side you're heading to.
  function showMonth(d) {
    const dir = Math.sign(d - view);
    if (!dir) return;
    view = startOfMonth(d);
    renderMonth();
    const slide = (el, px) => play(el, [{ opacity: 0, transform: `translateX(${dir * px}px)` }, { opacity: 1, transform: "none" }], { duration: 380 });
    slide($("#monthTitle"), 28); slide($("#dialDays"), 0);
    play($("#dialDays"), [{ transform: `rotate(${dir * 14}deg)` }, { transform: "none" }], { duration: 620 });
  }
  const goMonth = (delta) => { buzz(); showMonth(new Date(view.getFullYear(), view.getMonth() + delta, 1)); };
  $("#prevMonth").addEventListener("click", () => goMonth(-1));
  $("#nextMonth").addEventListener("click", () => goMonth(1));
  $("#todayBtn").addEventListener("click", () => showMonth(startOfMonth(new Date())));
  $("#addShiftBtn").addEventListener("click", () => {
    const today = new Date();
    const inView = today.getMonth() === view.getMonth() && today.getFullYear() === view.getFullYear();
    openShift(null, { date: inView ? ymd(today) : ymd(view) });
  });
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !$("#appLock").hidden) return; // Alt+← is the browser's Back
    if (!appOpen || document.querySelector("dialog[open]") || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === "ArrowLeft") goMonth(-1);
    if (e.key === "ArrowRight") goMonth(1);
  });

  // Swipe left/right on the dial to change month. The ring turns with your finger and springs back if you let go early.
  (() => {
    let x0 = null, y0 = null, turn = 0;
    const card = $("#dial"), ring = $("#dialDays");
    const back = () => { if (turn) { ring.style.transform = ""; play(ring, [{ transform: `rotate(${turn}deg)` }, { transform: "none" }], { duration: 420, easing: SPRING }); } turn = 0; };
    card.addEventListener("touchstart", (e) => { if (e.touches.length > 1) { x0 = null; back(); return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    card.addEventListener("touchmove", (e) => {
      if (x0 === null || calm()) return;
      const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
      if (!turn && (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.5)) return;
      turn = Math.max(-16, Math.min(16, dx * .11)); ring.style.transform = `rotate(${turn}deg)`;
    }, { passive: true });
    card.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { turn = 0; ring.style.transform = ""; goMonth(dx < 0 ? 1 : -1); } else back();
    }, { passive: true });
    card.addEventListener("touchcancel", () => { x0 = null; back(); }, { passive: true });
  })();

  /* ---------------- paydays, tax and net pay (Germany) ----------------
     Each job has its own pay period and payday (e.g. "16th to 15th, paid on the 20th").
     The Paydays panel shows, per job and per payday, what you've earned so far and what it
     leaves after tax and insurance. It updates live while you're clocked in.
     The maths lives in api/v1/de-payroll.js, an independent library other apps can use too.
     Rates come from api/v1/de/<year>.json, fetched fresh, so publishing a new rates file updates
     every copy of the app. The last good copy of each year is kept for offline use.
     Personal tax details stay on this device only. Pay schedules sync with your jobs once the
     database has the columns from supabase.sql section 7; until then they stay on this device. */
  const TAX_DEFAULTS = {
    german: null, state: "BE", age: 25, children: 0, under25: "", extraRate: "", church: false,
    // Life questions; the tax class follows from them unless the payslip says otherwise (classManual).
    married: false, partnerWorks: false, share: "0.5", singleParent: false, classManual: "",
    taxClass: 1, // worked out in taxProfile()
    mainJob: null, jobs: {}, // jobId -> { category, periodEnd, payDay }
    category: "parttime", mode: "gross", amount: "", second: false, // quick calculator
  };
  // The suggested class and the reason, from the life questions.
  const suggestClass = (p) => !window.GermanPayroll ? { taxClass: 1, why: "" } : GermanPayroll.findTaxClass({
    married: !!p.married, partnerWorks: !!p.partnerWorks, yourShare: Number(p.share) || 0.5, singleParent: !!p.singleParent,
  });
  const JOB_DEFAULTS = { category: "parttime", periodEnd: 0, payDay: 0 };
  const taxDialog = $("#taxDialog");
  const tf = $("#taxForm");
  const ROMAN = ["I", "II", "III", "IV", "V", "VI"];
  const euro = (n) => fmtNum({ style: "currency", currency: "EUR" }, n);
  const pct = (n) => fmtNum({ style: "percent", maximumFractionDigits: 1 }, n);
  const ord = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
  const isoDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const shortDate = (s) => fmtDate(isoDate(s), { day: "numeric", month: "short" });
  const payDate = (s) => fmtDate(isoDate(s), { weekday: "short", day: "numeric", month: "short" });

  function taxProfile() {
    const saved = store.get(taxKey()) || {};
    const p = Object.assign({}, TAX_DEFAULTS, saved);
    p.jobs = Object.assign({}, p.jobs);
    // Profiles saved before the life questions only had a class: keep it as the payslip class.
    if (!("classManual" in saved) && saved.taxClass && Number(saved.taxClass) !== 1) p.classManual = String(saved.taxClass);
    if (!/^[1-5]$/.test(String(p.classManual))) p.classManual = "";
    p.taxClass = p.classManual ? Number(p.classManual) : suggestClass(p).taxClass;
    if (p.category === "employee") p.category = "parttime"; // same rules; one choice in the form
    if (p.german === null) p.german = !settings || !settings.currency || settings.currency === "EUR";
    const list = wageJobs();
    // Synced schedules (on your account) win over the copy on this device.
    if (payColumns()) {
      list.forEach((j) => { if (j.payDay !== undefined) p.jobs[j.id] = { category: j.payKind, periodEnd: j.payPeriodEnd, payDay: j.payDay }; });
      const main = list.find((j) => j.payMain);
      if (main) p.mainJob = main.id;
    }
    // Not chosen yet: suggest the job that paid most in the last three months (usually the main one).
    if (!list.some((j) => j.id === p.mainJob)) p.mainJob = bestEarner(list);
    return p;
  }
  function bestEarner(list) {
    if (!list.length) return null;
    const since = ymd(new Date(Date.now() - 92 * 86400000));
    const pay = (j) => shifts.filter((s) => s.jobId === j.id && s.date >= since).reduce((a, s) => a + shiftPay(s), 0);
    return list.reduce((best, j) => (pay(j) > pay(best) ? j : best), list[0]).id;
  }
  const jobSetup = (p, id) => {
    const j = jobById(id);
    if (j && j.payDay !== undefined && !p.jobs[id]) return { category: j.payKind, periodEnd: j.payPeriodEnd, payDay: j.payDay };
    return Object.assign({}, JOB_DEFAULTS, p.jobs[id] || {});
  };

  // Send changed schedules to your account, so every device shows the same paydays.
  function syncPaySetup(p) {
    if (!payColumns()) return;
    const ops = [];
    activeJobs().forEach((j) => {
      const s = Object.assign({}, JOB_DEFAULTS, p.jobs[j.id] || {});
      const want = { payKind: s.category, payPeriodEnd: Number(s.periodEnd) || 0, payDay: Number(s.payDay) || 0, payMain: p.mainJob === j.id };
      if (j.payKind !== want.payKind || j.payPeriodEnd !== want.payPeriodEnd || j.payDay !== want.payDay || j.payMain !== want.payMain) {
        ops.push({ table: "jobs", op: "upsert", row: jobToRow(Object.assign({}, j, want)) });
      }
    });
    if (ops.length) queue(...ops);
  }
  // First time the columns appear: move schedules set up on this device to your account, once.
  function adoptLocalPaySetup() {
    if (!payColumns() || !user) return;
    const saved = store.get(taxKey());
    if (!saved || saved.paySynced || !saved.jobs || !Object.keys(saved.jobs).length) return;
    const p = Object.assign({}, TAX_DEFAULTS, saved);
    const list = activeJobs();
    if (!list.some((j) => j.id === p.mainJob)) p.mainJob = list.length ? list[0].id : null;
    // Only jobs the server still has on its defaults take the device's schedule.
    const fresh = (j) => j.payKind === "parttime" && !j.payPeriodEnd && !j.payDay && !j.payMain;
    p.jobs = Object.fromEntries(Object.entries(p.jobs).filter(([id]) => { const j = jobById(id); return j && fresh(j); }));
    store.set(taxKey(), Object.assign({}, saved, { paySynced: true, jobs: {} })); // your account holds them now
    const merged = Object.assign({}, p, { jobs: Object.assign({}, ...list.map((j) => ({ [j.id]: { category: j.payKind, periodEnd: j.payPeriodEnd, payDay: j.payDay } })), p.jobs) });
    if (list.some((j) => j.payMain)) merged.mainJob = list.find((j) => j.payMain).id;
    syncPaySetup(merged);
  }

  const apiBase = () => {
    const s = document.querySelector('script[src$="de-payroll.js"]');
    return s ? s.src.replace(/[^/]*$/, "") : "api/v1/";
  };

  // Rates for a tax year: from the network, else the copy saved on this device.
  async function ratesFor(year) {
    if (ratesByYear[year]) return ratesByYear[year];
    if (!window.GermanPayroll) throw new Error("The tax calculator didn't load. Reload the page and try again.");
    let saved = store.get("punchcard.taxRates") || {};
    if (saved.incomeTax) saved = { [saved.year]: saved }; // older single-year format
    try {
      const r = await GermanPayroll.loadRates({ base: apiBase(), year });
      saved[year] = r; store.set("punchcard.taxRates", saved);
      ratesByYear[year] = r;
    } catch (e) {
      const copy = saved[year] || Object.values(saved).filter((r) => r.year <= year).sort((a, b) => b.year - a.year)[0];
      if (!copy) throw e;
      ratesByYear[year] = Object.assign({}, copy, { offline: true });
    }
    return ratesByYear[year];
  }

  function taxInput(p, category, gross, second) {
    const extra = parseFloat(String(p.extraRate).replace(",", "."));
    return {
      category, gross, taxClass: second && category !== "minijob" ? 6 : Number(p.taxClass), state: p.state, church: !!p.church,
      age: Number(p.age) || 25, children: Number(p.children) || 0, childrenUnder25: p.under25 === "" || p.under25 == null ? undefined : Number(p.under25),
      healthAdditionalRate: Number.isFinite(extra) ? extra / 100 : undefined,
    };
  }

  /* ----- what each payday brings ----- */
  // Everything earned per job and pay period, including the shift running right now.
  function payItems(now = new Date()) {
    if (!window.GermanPayroll || !settings) return [];
    const p = taxProfile(), today = ymd(now), items = [];
    const list = activeJobs();
    const sole = list.length === 1 ? list[0] : null;
    const jobsShown = list.filter((j) => !billedJob(j.id));
    // Archived jobs still get paid for shifts that haven't been paid yet.
    jobs.filter((j) => j.archived && !billedJob(j.id)).forEach((j) => jobsShown.push(j));
    jobsShown.forEach((job) => {
      const setup = jobSetup(p, job.id);
      const periods = GermanPayroll.openPayPeriods(today, setup);
      periods.forEach((per) => {
        const { gross, hours, live, list: inPer } = periodSum(job, per, now, sole);
        if (job.archived && !gross) return;
        if (!per.current && !gross) return;
        items.push({ job, setup, per, gross, hours, live, shifts: inPer.length, main: p.mainJob === job.id });
      });
    });
    // What clients owe you arrives on the invoice's due date.
    if (INV()) INV().due().forEach((v) => {
      const job = jobById(v.jobId) || { id: v.jobId, name: v.name, color: 0, sort: 99 };
      items.push({ job, inv: v, setup: { category: "" }, per: { start: v.due, end: v.due, payday: v.due, current: false, taxYear: Number(v.due.slice(0, 4)) }, gross: v.total, hours: 0, live: false, shifts: 0, main: false });
    });
    return items.sort((a, b) => a.per.payday.localeCompare(b.per.payday) || a.job.sort - b.job.sort);
  }

  // How a job is taxed. A minijobber can opt out of the pension contribution. Whoever regularly earns more than a midijob pays in full in a short month too.
  const jobInput = (p, id, category, gross, main) => ({ ...taxInput(p, category, gross, !main), minijobPensionOptOut: !!(p.optOut && p.optOut[id]), fullContributions: !!(p.full && p.full[id]) });
  function netFor(item, p, rates) {
    if (!rates || !p.german || item.inv) return null;
    try {
      return GermanPayroll.calculate(jobInput(p, item.job.id, item.setup.category, item.gross, item.main), rates);
    } catch { return null; }
  }
  // One job in one pay period: finished shifts, and the one running now.
  function periodSum(job, per, now, sole) {
    const active = settings.active_start ? { start: new Date(settings.active_start), jobId: settings.active_job_id || (sole && sole.id) } : null;
    const list = shifts.filter((s) => (s.jobId === job.id || (!s.jobId && sole && sole.id === job.id)) && s.date >= per.start && s.date <= per.end);
    let gross = list.reduce((a, s) => a + shiftPay(s), 0), hours = list.reduce((a, s) => a + shiftHours(s), 0), live = false;
    if (active && active.jobId === job.id) {
      const d = ymd(active.start);
      if (d >= per.start && d <= per.end) { const h = liveHours(now.getTime()); gross += h * (Number(job.rate) || 0); hours += h; live = true; }
    }
    return { gross: Math.round(gross * 100) / 100, hours, live, list };
  }
  // Every payday between two days, past ones too: for the spending calculator and the payslip check (money.js).
  async function paysBetween(from, to) {
    if (!window.GermanPayroll || !settings || !user) return [];
    const p = taxProfile(), now = new Date(), act = activeJobs(), sole = act.length === 1 ? act[0] : null, out = [];
    jobs.filter((j) => !billedJob(j.id)).forEach((job) => {
      const setup = jobSetup(p, job.id), seen = new Set(), d = isoDate(from), end = isoDate(to);
      d.setDate(d.getDate() - 75); end.setDate(end.getDate() + 5);
      for (; d <= end; d.setDate(d.getDate() + 14)) {
        const per = GermanPayroll.payPeriod(ymd(d), setup);
        if (seen.has(per.start) || per.payday < from || per.payday > to) continue;
        seen.add(per.start);
        const s = periodSum(job, per, now, sole);
        if (s.gross) out.push({ job, setup, per, main: p.mainJob === job.id, ...s });
      }
    });
    if (p.german) await Promise.all([...new Set(out.map((i) => i.per.taxYear))].map((y) => ratesFor(y).catch(() => null)));
    return out.map((i) => {
      const result = netFor(i, p, ratesByYear[i.per.taxYear]);
      return { jobId: i.job.id, name: i.job.name, color: jobColor(i.job), start: i.per.start, end: i.per.end, payday: i.per.payday, year: i.per.taxYear, gross: i.gross, hours: i.hours, live: i.live, main: i.main, result, net: result ? result.monthly.net : i.gross,
        shifts: i.list.map((s) => ({ date: s.date, start: s.start, end: s.end, hours: shiftHours(s), pay: shiftPay(s) })).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)) };
    });
  }
  // The payslip shows a different tax class, church tax, extra rate …: take it over into the settings, only when asked.
  async function takeFromSlip(jobId, changes) {
    const p = taxProfile(), kinds = jobSetup(p, jobId); p.jobs[jobId] = kinds; p.optOut = Object.assign({}, p.optOut); p.full = Object.assign({}, p.full);
    changes.forEach(({ key, slip }) => {
      if (key === "taxClass" && slip <= 5) { p.classManual = String(slip); p.mainJob = jobId; }
      if (key === "church") p.church = !!slip;
      if (key === "extraRate") p.extraRate = (slip * 100).toFixed(2);
      if (key === "children") { p.children = slip; p.under25 = ""; }
      if (key === "category") kinds.category = slip;
      if (key === "optOut") p.optOut[jobId] = !!slip;
      if (key === "full") p.full[jobId] = !!slip;
    });
    store.set(taxKey(), payColumns() ? Object.assign({}, p, { jobs: {}, paySynced: true }) : p);
    syncPaySetup(p); paydaySig = ""; await renderPaydays();
  }

  // A period ending next year uses the newest published rates until that year's are out.
  function earlyRatesNote(rows) {
    const early = [...new Set(rows.filter((r) => r.result && r.result.year < r.per.taxYear).map((r) => r.per.taxYear))];
    return early.length ? ` Pay for ${early.join(", ")} uses the ${rows.find((r) => r.result).result.year} rates until the new ones are published.` : "";
  }
  // Early in a year the insurance figures can be new while the wage tax tables are still last year's.
  function provisionalNote(years) {
    const y = [...new Set(years)].filter((n) => ratesByYear[n] && ratesByYear[n].status === "provisional" && ratesByYear[n].year === n);
    return y.length ? ` Pay for ${y[0]} uses the ${y[0]} insurance figures. Wage tax follows the ${y[0] - 1} tables until the new ones are decided.` : "";
  }

  // Two minijobs at once are fine only while together they stay under the limit.
  function minijobWarning(rows) {
    const mini = rows.filter((r) => r.per.current && r.result && r.result.appliedRules === "minijob");
    const limit = mini.length ? ratesByYear[mini[0].per.taxYear].minijob.limitMonthly : 0;
    const total = mini.reduce((a, r) => a + r.gross, 0);
    return mini.length > 1 && total > limit
      ? ` Your minijobs together are over ${money(limit)} this month, so they may count as insurable jobs. Check with your employers.`
      : "";
  }

  let paydaySig = "", lastPayRender = 0, adoptedFor = null, payRun = 0;
  async function renderPaydays() {
    const listEl = $("#paydayList");
    if (!listEl || !settings) return;
    if (user && adoptedFor !== user.id && payColumns() && !outbox.length) { adoptedFor = user.id; adoptLocalPaySetup(); }
    lastPayRender = Date.now();
    const run = ++payRun;
    if (INV()) INV().render();
    if (MONEY()) MONEY().render();
    const p = taxProfile();
    const items = payItems();
    const years = [...new Set(items.filter((i) => !i.inv).map((i) => i.per.taxYear))];
    if (p.german && window.GermanPayroll) {
      await Promise.all(years.map((y) => ratesFor(y).catch(() => null)));
      if (run !== payRun || !settings) return; // a newer refresh started, or you signed out meanwhile
    }
    const rows = items.map((it) => {
      const rates = ratesByYear[it.per.taxYear];
      return Object.assign(it, { result: netFor(it, p, rates) });
    });
    const sig = JSON.stringify([ymd(new Date()), !!store.get(taxKey()), p.german, rows.map((r) => [r.job.id, r.job.name, r.job.color, r.per.payday, r.gross, r.live, r.result && r.result.monthly.net, r.result && r.result.monthly.taxes, r.main, r.setup.category, r.inv && r.inv.no])]);
    renderLimits(p);
    if (sig === paydaySig) return;
    paydaySig = sig;
    const todayD = isoDate(ymd(new Date()));
    const old = new Map([...listEl.children].map((li) => [li.dataset.key, li])), added = [];
    rows.forEach((r, at) => {
      // The same payday keeps its row, so amounts count up in place while you work instead of blinking.
      const key = r.inv ? `inv|${r.inv.id}` : `${r.job.id}|${r.per.start}|${r.result ? "net" : "gross"}`;
      let li = old.get(key);
      const isNew = !li;
      old.delete(key);
      if (isNew) { li = document.createElement("li"); li.dataset.key = key; added.push(li); }
      if (listEl.children[at] !== li) listEl.insertBefore(li, listEl.children[at] || null);
      li.className = "payday" + (r.live ? " live" : "") + (r.per.current ? "" : " due");
      li.style.setProperty("--c", jobColor(r.job));
      const days = Math.round((isoDate(r.per.payday) - todayD) / 86400000);
      const when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days < 0 ? (r.inv ? "Overdue" : "Paid") : `In ${days} days`;
      if (isNew) li.innerHTML =
        '<div class="pd-when"><b></b><span></span></div>' +
        '<div class="pd-what"><span class="pd-job"><i aria-hidden="true"></i><span translate="no"></span><em></em></span><span class="pd-period"></span><span class="pd-period pd-rules" hidden></span></div>' +
        '<div class="pd-money"><b></b><span></span></div>';
      const [whenB, whenS] = li.querySelectorAll(".pd-when > *");
      scramble(whenB, payDate(r.per.payday)); scramble(whenS, when);
      scramble($(".pd-job > span", li), r.job.name);
      scramble($(".pd-job > em", li), r.job.archived ? " (removed)" : "");
      const span = `${shortDate(r.per.start)} – ${shortDate(r.per.end)}`;
      scramble($(".pd-period", li), r.inv ? `Invoice ${r.inv.no}` : r.per.current
        ? `${span}, so far${r.live ? ", incl. this shift" : ""}`
        : `${span}, finished`);
      const [moneyB, moneyS] = li.querySelectorAll(".pd-money > *");
      if (r.result) {
        countTo(moneyB, r.result.monthly.net, money, 700);
        scramble(moneyS, `of ${money(r.gross)} gross`);
        // Visible, not only on hover: which rules apply and what's taken off.
        const rules = r.result.appliedRules === "minijob" ? "Minijob rules"
          : r.main ? `Main job, class ${ROMAN[r.result.input.taxClass - 1]}` : "Second job, class VI";
        const d = $(".pd-rules", li);
        d.hidden = false;
        scramble(d, `${rules}: tax ${money(r.result.monthly.taxes)}, insurance ${money(r.result.monthly.insurance)}`);
      } else {
        countTo(moneyB, r.gross, money, 700);
        scramble(moneyS, r.inv ? "before income tax" : p.german ? "gross (rates not loaded)" : "gross");
      }
    });
    old.forEach((li) => li.remove());
    stagger(added, { delay: 60 });
    $("#paydayEmpty").hidden = rows.length > 0;
    const note = $("#paydayNote");
    const anyLive = rows.some((r) => r.live);
    scramble(note, !p.german ? "Gross pay. Turn on German tax and insurance in Tax & pay setup to see take-home pay."
      : (anyLive ? "Updating live while you're on shift. " : "") +
        "Take-home estimates after tax and insurance." +
        (settings.currency && settings.currency !== "EUR" ? ` Your ${settings.currency} amounts are treated as euros.` : "") +
        minijobWarning(rows) + earlyRatesNote(rows) + provisionalNote(rows.filter((r) => !r.inv).map((r) => r.per.taxYear)));
    renderNextPay(rows, p);
  }

  // The headline: the next date money reaches your bank account, and how much.
  function renderNextPay(rows, p) {
    const box = $("#nextPay");
    if (!box) return;
    const setupDone = !!store.get(taxKey());
    // A payday moved forward by a weekend can already be over while its period still runs: skip it here.
    const today = ymd(new Date());
    const upcoming = rows.filter((r) => r.gross > 0 && r.per.payday >= today).sort((a, b) => a.per.payday.localeCompare(b.per.payday));
    payDates = rows.filter((r) => r.gross > 0).map((r) => r.per.payday);
    drawPays();
    nextPays = upcoming.map((r) => ({ day: r.per.payday, job: r.job.name, amount: r.result ? r.result.monthly.net : r.gross, net: !!r.result }));
    syncReminders();
    $("#npSetup").hidden = setupDone && p.german;
    box.hidden = false;
    if (!upcoming.length) {
      setText($("#npAmount"), "");
      npSig = "";
      $("#npRunway").hidden = true;
      $("#npWhen").textContent = shifts.length ? "Nothing on the way yet. Clock in or log a shift, and your next payday shows here."
        : "Log your first shift and Verdiento shows here what reaches your bank account, and when.";
      return;
    }
    const day = upcoming[0].per.payday;
    const same = upcoming.filter((r) => r.per.payday === day);
    const net = same.every((r) => r.result);
    const total = same.reduce((a, r) => a + (r.result ? r.result.monthly.net : r.gross), 0);
    const days = Math.round((isoDate(day) - isoDate(ymd(new Date()))) / 86400000);
    const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
    countTo($("#npAmount"), total, money, 1100);
    if (days === 0) payDayParty(day);
    const names = same.map((r) => r.job.name).join(" and "), soFar = same.some((r) => r.per.current);
    const sig = [day, net, when, names, soFar, same.every((r) => r.inv)].join("|");
    if (sig === npSig) return;
    npSig = sig;
    const run = $("#npRunway");
    run.hidden = days < 1 || days > 35;
    run.textContent = "";
    if (!run.hidden) {
      const line = document.createElement("div"), ends = document.createElement("p");
      line.className = "rw-days";
      for (let i = 0; i <= days; i++) { const d = new Date(); d.setDate(d.getDate() + i); const t = document.createElement("i"); if (i === days) t.className = "coin"; else if (d.getDay() % 6 === 0) t.className = "off"; line.append(t); }
      ends.append(...["Today", shortDate(day)].map((x) => { const s = document.createElement("span"); s.textContent = x; return s; }));
      run.append(line, ends);
      stagger(line.children, { y: 6, step: 18, duration: 300 });
    }
    $("#npWhen").textContent = "";
    const strong = document.createElement("strong");
    strong.textContent = payDate(day);
    $("#npWhen").append(
      document.createTextNode(net ? "To your bank account on " : same.every((r) => r.inv) ? "Invoice due on " : "Gross pay on "), strong,
      document.createTextNode(` (${when}), from ${names}${soFar ? ", so far" : ""}.`));
  }
  let npSig = "";
  // Once on the day itself.
  function payDayParty(day) {
    const k = `punchcard.party.${user.id}`;
    if (store.get(k) === day) return;
    store.set(k, day);
    setTimeout(() => { if (appOpen) burst($("#npAmount"), 36); }, 900);
  }

  /* ----- your goal for the month ----- */
  // Kept on this device. Compared with the month's pay before tax, the number above it.
  const goalKey = () => `punchcard.goal.${user.id}`;
  function renderGoal(pay) {
    const g = store.get(goalKey()) || {}, goal = Number(g.amount) || 0, bar = $("#goalBar");
    bar.hidden = !goal;
    scramble($("#goalBtn"), goal ? "Change" : "Set a goal for the month");
    if (!goal) { scramble($("#goalText"), ""); return; }
    const share = pay / goal;
    $("i", bar).style.transform = `scaleX(${Math.min(1, share)})`;
    bar.classList.toggle("done", share >= 1);
    scramble($("#goalText"), share >= 1 ? `Goal of ${money(goal)} reached` : `${pct(Math.floor(share * 1000) / 1000)} of your ${money(goal)} goal`);
    const month = ymd(view).slice(0, 7);
    if (share >= 1 && month === ymd(new Date()).slice(0, 7) && g.reached !== month) {
      store.set(goalKey(), { amount: goal, reached: month });
      setTimeout(() => { if (appOpen) { burst(bar, 30); buzz(true); toast("You've reached your goal for this month."); } }, 1200);
    }
  }
  const goalDialog = $("#goalDialog"), gf = $("#goalForm");
  $("#goalBtn").addEventListener("click", () => {
    const g = store.get(goalKey()) || {};
    gf.amount.value = g.amount || "";
    $("#goalCur").textContent = settings.currency;
    $("#goalDel").hidden = !g.amount;
    goalDialog.showModal();
  });
  gf.addEventListener("submit", (e) => {
    e.preventDefault();
    const n = clampRate(gf.amount.value);
    if (n) store.set(goalKey(), { amount: n }); else store.del(goalKey());
    goalDialog.close();
    renderMonth();
    toast(n ? "Goal saved on this device." : "Goal removed.");
  });
  $("#goalDel").addEventListener("click", () => { store.del(goalKey()); goalDialog.close(); renderMonth(); toast("Goal removed."); });

  /* ----- the greeting ----- */
  function renderHello() {
    const now = new Date(), h = now.getHours(), part = h < 11 ? "morning" : h < 18 ? "afternoon" : "evening";
    scramble($("#hello"), `Good ${part}${settings.name ? `, ${settings.name}` : ""}`);
    scramble($("#helloDay"), fmtDate(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  }

  /* ----- how the month adds up: pay so far, day by day, beside the month before ----- */
  const plot = $("#earnPlot");
  let earnSig = "", earn = null;
  function daily(first) { // pay added up to the end of each day; [0] is the start of the month
    const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), key = ymd(first).slice(0, 7), out = Array(n + 1).fill(0);
    shifts.forEach((s) => { if (s.date.startsWith(key)) out[Number(s.date.slice(8))] += shiftPay(s); });
    for (let i = 1; i <= n; i++) out[i] += out[i - 1];
    return out;
  }
  function renderEarn(force = false) {
    const now = new Date(), prevM = new Date(view.getFullYear(), view.getMonth() - 1, 1), cur = daily(view), prev = daily(prevM), days = cur.length - 1;
    const isNow = ymd(view).slice(0, 7) === ymd(now).slice(0, 7), last = isNow ? now.getDate() : days, goal = Number((store.get(goalKey()) || {}).amount) || 0;
    const total = cur[days], before = prev[prev.length - 1];
    $("#earn").hidden = !total && !before;
    if ($("#earn").hidden) { earnSig = ""; return; }
    const W = Math.round(plot.clientWidth), H = Math.round(plot.clientHeight);
    if (!W || !H) return;
    const sig = JSON.stringify([LANG, settings.currency, ymd(view), last, goal, W, H, cur, prev]);
    if (sig === earnSig && !force) return;
    const grow = !earn || earn.key !== ymd(view);
    earnSig = sig;
    const name = (d) => fmtDate(d, { month: "long" });
    scramble($("#earnLegend .l-now span"), name(view)); scramble($("#earnLegend .l-prev span"), name(prevM));
    $("#earnLegend .l-prev").hidden = !before;
    const at = cur[last], then = prev[Math.min(last, prev.length - 1)], diff = Math.round((at - then) * 100) / 100;
    const say = !before ? `${money(at)} so far, before tax.` : isNow
      ? (diff ? `${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than at this point in ${name(prevM)}.` : `The same as at this point in ${name(prevM)}.`)
      : (diff ? `${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than in ${name(prevM)}.` : `The same as in ${name(prevM)}.`);
    scramble($("#earnSay"), say);
    plot.setAttribute("aria-label", `${name(view)}: ${money(at)}. ${name(prevM)}: ${money(before)}.`);

    const most = Math.max(cur[last], before, goal && goal < 1.8 * Math.max(cur[last], before) ? goal : 0, 1);
    const raw = most / 3.2, p10 = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p10).find((k) => k >= raw), top = Math.max(step * Math.ceil(most / step), step);
    const L = 4, R = 58, T = 14, B = 26, x = (d) => L + (W - L - R) * d / Math.max(days, prev.length - 1), y = (v) => T + (H - T - B) * (1 - v / top);
    const path = (a, n) => a.slice(0, n + 1).map((v, d) => `${d ? "L" : "M"}${x(d).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, "aria-hidden": "true" }), put = (p, tag, attrs, text) => { const e = svgEl(tag, attrs); if (text != null) e.textContent = text; p.append(e); return e; };
    const defs = put(svg, "defs", {}), gr = put(defs, "linearGradient", { id: "earnFill", x1: 0, y1: 0, x2: 0, y2: 1 });
    put(gr, "stop", { offset: 0, class: "g0" }); put(gr, "stop", { offset: 1, class: "g1" });
    for (let v = 0; v <= top + 1e-9; v += step) { put(svg, "line", { class: "e-grid", x1: L, x2: W - R, y1: y(v), y2: y(v) }); put(svg, "text", { class: "e-tick", x: W, y: y(v) + 4, "text-anchor": "end" }, moneyShort(v)); }
    for (let d = 1; d <= days; d += 7) put(svg, "text", { class: "e-tick", x: x(d), y: H - 6, "text-anchor": "middle" }, String(d));
    if (goal && goal <= top) { put(svg, "line", { class: "e-goal", x1: L, x2: W - R, y1: y(goal), y2: y(goal) }); put(svg, "text", { class: "e-goal-t", x: L + 6, y: y(goal) - 6 }, "Goal"); }
    const body = put(svg, "g", {});
    if (before) put(body, "path", { class: "e-prev", d: path(prev, prev.length - 1) });
    put(body, "path", { class: "e-area", d: `${path(cur, last)}L${x(last).toFixed(1)} ${y(0)}L${x(0)} ${y(0)}Z`, fill: "url(#earnFill)" });
    put(body, "path", { class: "e-now", d: path(cur, last) });
    const cross = put(svg, "line", { class: "e-cross", y1: T, y2: H - B });
    const dotP = put(svg, "circle", { class: "e-dot prev", r: 4.5 }), dot = put(svg, "circle", { class: "e-dot", r: 6 });
    const tip = document.createElement("div");
    tip.className = "earn-tip"; tip.innerHTML = "<span></span><b></b><small></small>";
    plot.textContent = ""; plot.append(svg, tip);
    earn = { key: ymd(view), x, y, cur, prev, last, days, W, before, cross, dot, dotP, tip, prevM };
    pointEarn(null);
    if (grow) { play(body, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 -2% 0 0)" }], { duration: 1100, delay: 200, fill: "backwards" }); play(tip, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 1000, fill: "backwards" }); }
  }
  // The marker rests on today and follows the pointer.
  function pointEarn(day) {
    if (!earn) return;
    const { x, y, cur, prev, last, W, before, cross, dot, dotP, tip, prevM } = earn, hover = day != null, d = hover ? Math.max(1, Math.min(last, day)) : last, px = x(d);
    dot.setAttribute("cx", px); dot.setAttribute("cy", y(cur[d]));
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.classList.toggle("on", hover);
    const was = prev[Math.min(d, prev.length - 1)], showWas = hover && before;
    dotP.setAttribute("cx", x(Math.min(d, prev.length - 1))); dotP.setAttribute("cy", y(was)); dotP.classList.toggle("on", !!showWas);
    $("span", tip).textContent = fmtDate(new Date(view.getFullYear(), view.getMonth(), d), { day: "numeric", month: "short" });
    $("b", tip).textContent = money(cur[d]);
    $("small", tip).textContent = showWas ? `${fmtDate(prevM, { month: "short" })} ${money(was)}` : "";
    const w = tip.offsetWidth, h = tip.offsetHeight, left = Math.max(0, Math.min(W - w, px - w / 2)), up = y(cur[d]) - h - 14;
    tip.style.transform = `translate(${left.toFixed(1)}px, ${(up < 0 ? y(cur[d]) + 16 : up).toFixed(1)}px)`;
  }
  const dayAt = (e) => { const r = plot.getBoundingClientRect(); return Math.round((e.clientX - r.left - earn.x(0)) / (earn.x(1) - earn.x(0))); };
  plot.addEventListener("pointermove", (e) => { if (earn) pointEarn(dayAt(e)); });
  plot.addEventListener("pointerdown", (e) => { if (earn) pointEarn(dayAt(e)); });
  plot.addEventListener("pointerleave", () => pointEarn(null));
  if ("ResizeObserver" in window) new ResizeObserver(() => { if (settings && appOpen) renderEarn(); }).observe(plot);

  /* ----- the last six months ----- */
  let trendSig = "";
  function renderTrend() {
    const box = $("#trendBars"), now = startOfMonth(new Date());
    const end = view > now ? view : (now.getFullYear() - view.getFullYear()) * 12 + now.getMonth() - view.getMonth() > 5 ? new Date(view.getFullYear(), view.getMonth() + 5, 1) : now;
    const months = [];
    for (let i = 5; i >= 0; i--) { const d = new Date(end.getFullYear(), end.getMonth() - i, 1); months.push({ d, key: ymd(d).slice(0, 7), pay: 0, hrs: 0 }); }
    const by = new Map(months.map((m) => [m.key, m]));
    shifts.forEach((s) => { const m = by.get(s.date.slice(0, 7)); if (m) { m.pay += shiftPay(s); m.hrs += shiftHours(s); } });
    const worked = months.filter((m) => m.pay > 0), top = Math.max(...months.map((m) => m.pay));
    $("#trend").hidden = worked.length < 2;
    if (worked.length < 2) { trendSig = ""; return; }
    const cur = ymd(view).slice(0, 7), sig = JSON.stringify([settings.currency, months.map((m) => [m.key, Math.round(m.pay * 100), m.hrs])]);
    // Finished months only: a month that's still running would pull the average down.
    const full = worked.filter((m) => m.d < now);
    scramble($("#trendNote"), full.length ? `On average ${money(full.reduce((a, m) => a + m.pay, 0) / full.length)} in a finished month, before tax.` : "");
    const first = !box.children.length;
    if (sig !== trendSig) {
      trendSig = sig;
      if (box.children.length !== 6) {
        box.textContent = "";
        for (let i = 0; i < 6; i++) {
          const b = document.createElement("button");
          b.type = "button"; b.className = "bar";
          b.innerHTML = '<b></b><span class="bar-track" aria-hidden="true"><i></i></span><small></small>';
          b.addEventListener("click", () => { buzz(); showMonth(parseYmd(b.dataset.month + "-01")); });
          box.append(b);
        }
      }
      months.forEach((m, i) => {
        const b = box.children[i];
        b.dataset.month = m.key;
        b.setAttribute("aria-label", `${fmtDate(m.d, { month: "long", year: "numeric" })}: ${money(m.pay)}, ${hoursLabel(m.hrs)} hours`);
        scramble($("b", b), m.pay ? moneyShort(m.pay) : "–");
        scramble($("small", b), fmtDate(m.d, { month: "short" }));
        $("i", b).style.transform = `scaleY(${m.pay ? Math.max(.03, m.pay / top).toFixed(4) : 0})`; // grows by CSS transition
      });
      if (first) growBars();
    }
    [...box.children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.month === cur)));
  }
  function growBars() {
    $("#trendBars").querySelectorAll(".bar-track i").forEach((i, n) => play(i, [{ transform: "scaleY(0)" }, { transform: i.style.transform }], { duration: 800, delay: n * 70, fill: "backwards" }));
  }

  /* ----- limits that matter in Germany ----- */
  // The minijob limit for the calendar month, and the 20-hour week for working students.
  function renderLimits(p) {
    const box = $("#limitList"), now = new Date(), rates = ratesByYear[now.getFullYear()], rows = [];
    if (p.german && settings) {
      const kinds = wageJobs().map((j) => ({ j, kind: jobSetup(p, j.id).category }));
      const mini = kinds.filter((k) => k.kind === "minijob").map((k) => k.j);
      const live = settings.active_start ? { id: settings.active_job_id, h: liveHours() } : null;
      if (mini.length && rates) {
        const limit = rates.minijob.limitMonthly, month = ymd(now).slice(0, 7), ids = new Set(mini.map((j) => j.id));
        let sum = shifts.filter((s) => ids.has(s.jobId) && s.date.startsWith(month)).reduce((a, s) => a + shiftPay(s), 0);
        if (live && ids.has(live.id)) sum += live.h * jobById(live.id).rate;
        const left = limit - sum, rate = Math.max(...mini.map((j) => j.rate));
        rows.push({ key: "mini", name: "Minijob limit this month", value: `${money(sum)} of ${money(limit)}`, share: sum / limit,
          note: left < 0 ? `${money(-left)} over the limit. Now and then is allowed, but talk to your employer.`
            : rate > 0 ? `Room for about ${hoursLabel(Math.floor(left / rate * 2) / 2)} more hours.` : "" });
      }
      if (kinds.some((k) => k.kind === "student")) {
        const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
        const from = ymd(mon), to = ymd(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6));
        const h = shifts.filter((s) => s.date >= from && s.date <= to).reduce((a, s) => a + shiftHours(s), 0) + (live ? live.h : 0);
        rows.push({ key: "student", name: "Working student hours this week", value: `${hoursLabel(Math.round(h * 10) / 10)} of 20 h`, share: h / 20,
          note: h > 20 ? "Over 20 hours. In term time that can cost you the student insurance rate; evenings, weekends and holidays have exceptions." : "Up to 20 hours a week in term time, all jobs together." });
      }
    }
    $("#limits").hidden = !rows.length;
    [...box.children].forEach((li) => { if (!rows.some((r) => r.key === li.dataset.key)) li.remove(); });
    rows.forEach((r) => {
      let li = [...box.children].find((x) => x.dataset.key === r.key);
      if (!li) {
        li = document.createElement("li"); li.dataset.key = r.key;
        li.innerHTML = '<div class="lim-top"><span></span><b></b></div><div class="meter" aria-hidden="true"><i></i></div><p class="small-print"></p>';
        box.append(li);
      }
      scramble($("span", li), r.name); scramble($("b", li), r.value); scramble($("p", li), r.note);
      $("i", li).style.transform = `scaleX(${Math.min(1, r.share).toFixed(4)})`;
      li.dataset.level = r.share > 1 ? "over" : r.share > .85 ? "near" : "ok";
    });
  }

  /* ----- the setup dialog ----- */
  function periodOptions(sel, value) {
    sel.textContent = "";
    sel.add(new Option("1st to end of month", "0"));
    for (let n = 1; n <= 28; n++) sel.add(new Option(`${ord(n + 1)} to ${ord(n)}`, String(n)));
    sel.value = String(value);
  }
  function paydayOptions(sel, value) {
    sel.textContent = "";
    sel.add(new Option("Last day of the month", "0"));
    for (let n = 1; n <= 31; n++) sel.add(new Option(`The ${ord(n)}`, String(n)));
    sel.value = String(value);
  }

  function renderJobSetup(p) {
    const box = $("#taxJobs");
    box.textContent = "";
    const list = wageJobs();
    if (!list.length) { box.innerHTML = '<p class="small-print">Add a job in Settings first.</p>'; return; }
    list.forEach((job) => {
      const s = jobSetup(p, job.id);
      const fs = document.createElement("fieldset");
      fs.className = "tax-job"; fs.dataset.id = job.id;
      fs.style.setProperty("--c", jobColor(job));
      fs.innerHTML =
        '<legend><i aria-hidden="true"></i><span></span></legend>' +
        '<label>Kind of job <select data-k="category">' +
        '<option value="parttime">Employee (full- or part-time)</option>' +
        '<option value="minijob">Minijob</option><option value="student">Working student</option>' +
        '<option value="apprentice">Apprentice (Azubi)</option></select></label>' +
        '<p class="small-print kind-hint"></p>' +
        '<label class="check opt-out"><input type="checkbox" data-k="optOut"> No pension contribution (I opted out)</label>' +
        '<label class="check full-pay"><input type="checkbox" data-k="full"> My regular pay is above 2,000 € a month, all jobs together</label>' +
        '<div class="row2"><label>Pay period <select data-k="periodEnd"></select></label>' +
        '<label>Paid on <select data-k="payDay"></select></label></div>' +
        '<label class="check main-pick"><input type="radio" name="mainJob"> My main job</label>' +
        '<p class="small-print tax-job-next"></p>';
      $("legend span", fs).textContent = job.name;
      $("legend span", fs).setAttribute("translate", "no");
      $('[data-k="category"]', fs).value = s.category === "employee" ? "parttime" : s.category;
      $('[data-k="optOut"]', fs).checked = !!(p.optOut && p.optOut[job.id]);
      $('[data-k="full"]', fs).checked = !!(p.full && p.full[job.id]);
      periodOptions($('[data-k="periodEnd"]', fs), s.periodEnd);
      paydayOptions($('[data-k="payDay"]', fs), s.payDay);
      const radio = $('input[name="mainJob"]', fs);
      radio.value = job.id; radio.checked = p.mainJob === job.id;
      $(".main-pick", fs).hidden = list.length < 2;
      box.append(fs);
    });
    describeJobs();
  }

  // "Of them under 25" only matters with children.
  function syncUnder25() {
    const none = !(Number(tf.children.value) > 0);
    tf.under25.disabled = none;
    if (none) tf.under25.value = "";
    tf.under25.max = tf.children.value || 0;
  }

  // A plain explanation under each "Kind of job", so nobody has to know the German terms.
  // The limits come from the year's rates, so the texts can't fall behind.
  const limitNow = () => { const y = new Date().getFullYear(), r = ratesByYear[y] || Object.values(ratesByYear)[0]; return r ? r.minijob.limitMonthly : 603; };
  const KIND_HINTS = {
    parttime: (n) => `Most jobs. Up to ${n} € a month it's treated as a minijob automatically; from ${n} to 2,000 € you pay reduced insurance (midijob).`,
    minijob: (n) => `Your contract says minijob (up to ${n} € a month). No wage tax for you; you pay a small pension contribution unless you opted out.`,
    student: () => "You're enrolled at a university and work up to 20 hours a week in term time. You only pay pension insurance through the job.",
    apprentice: () => "Vocational training (Ausbildung). Up to 325 € a month your employer pays all the insurance.",
  };
  function describeJobs() {
    const today = ymd(new Date());
    tf.querySelectorAll(".tax-job").forEach((fs) => {
      $(".kind-hint", fs).textContent = (KIND_HINTS[$('[data-k="category"]', fs).value] || (() => ""))(limitNow());
      $(".opt-out", fs).hidden = $('[data-k="category"]', fs).value !== "minijob";
      $(".full-pay", fs).hidden = !["parttime", "student"].includes($('[data-k="category"]', fs).value);
      const s = { periodEnd: $('[data-k="periodEnd"]', fs).value, payDay: $('[data-k="payDay"]', fs).value };
      const per = GermanPayroll.payPeriod(today, s);
      const due = GermanPayroll.payPeriod(today, Object.assign({}, s, { weekendEarlier: false })).payday;
      const moved = due !== per.payday ? ` (the ${ord(isoDate(due).getDate())} is a weekend or public holiday, so it comes the working day before)` : "";
      $(".tax-job-next", fs).textContent = `Now: ${shortDate(per.start)} – ${shortDate(per.end)}, paid ${payDate(per.payday)}${moved}.`;
    });
  }

  // The average is shown in the box but not saved, so next year's average takes over by itself.
  function ownExtraRate() {
    const v = tf.extraRate.value, r = ratesByYear[new Date().getFullYear()];
    return r && v !== "" && Math.abs(Number(v) - r.socialInsurance.health.averageAdditionalRate * 100) < .005 ? "" : v;
  }

  function readTaxForm() {
    const p = taxProfile();
    const jobsMap = Object.assign({}, p.jobs), optOut = Object.assign({}, p.optOut), full = Object.assign({}, p.full);
    let main = p.mainJob;
    tf.querySelectorAll(".tax-job").forEach((fs) => {
      jobsMap[fs.dataset.id] = {
        category: $('[data-k="category"]', fs).value,
        periodEnd: Number($('[data-k="periodEnd"]', fs).value),
        payDay: Number($('[data-k="payDay"]', fs).value),
      };
      optOut[fs.dataset.id] = $('[data-k="optOut"]', fs).checked;
      full[fs.dataset.id] = $('[data-k="full"]', fs).checked;
      if ($('input[name="mainJob"]', fs).checked) main = fs.dataset.id;
    });
    const yes = (name) => tf.elements[name].value === "yes";
    Object.assign(p, {
      german: tf.german.checked, state: tf.state.value || p.state, under25: tf.under25.value,
      married: yes("married"), partnerWorks: yes("partnerWorks"), share: tf.elements.share.value || "0.5",
      singleParent: yes("singleParent"), classManual: tf.taxClass.value,
      age: tf.age.value, children: tf.children.value, extraRate: ownExtraRate(), church: yes("church"),
      mainJob: main, jobs: jobsMap, optOut, full,
      category: tf.category.value, mode: tf.mode.value, amount: tf.amount.value, second: tf.second.checked,
    });
    p.taxClass = p.classManual ? Number(p.classManual) : suggestClass(p).taxClass;
    return p;
  }

  // Show only the questions that apply, and the class they lead to, with the reason.
  function showSuggestion(p) {
    const show = (sel, on) => tf.querySelectorAll(`[data-if="${sel}"]`).forEach((el) => { el.hidden = !on; });
    show("married", p.married);
    show("partner", p.married && p.partnerWorks);
    show("single", !p.married);
    const r = suggestClass(p);
    const manual = p.classManual && Number(p.classManual) !== r.taxClass;
    $("#classSuggestTitle").textContent = manual
      ? `Using tax class ${ROMAN[p.taxClass - 1]} from your payslip`
      : `Your tax class: ${ROMAN[r.taxClass - 1]}${r.partnerClass ? ` (your partner: ${ROMAN[r.partnerClass - 1]})` : ""}`;
    $("#classSuggestWhy").textContent = manual
      ? `Based on your answers we'd suggest class ${ROMAN[r.taxClass - 1]}. If your payslip shows ${ROMAN[p.taxClass - 1]}, that's what your employer uses.`
      : r.why;
  }

  function fillTaxForm(p, rates) {
    const setYes = (name, on) => { tf.elements[name].value = on ? "yes" : "no"; };
    tf.german.checked = !!p.german;
    setYes("married", p.married); setYes("partnerWorks", p.partnerWorks); setYes("singleParent", p.singleParent); setYes("church", p.church);
    tf.elements.share.value = String(p.share || "0.5");
    tf.taxClass.value = p.classManual || "";
    $("#classManualBox").open = !!p.classManual;
    tf.state.value = p.state; tf.age.value = p.age; tf.children.value = p.children; tf.under25.value = p.under25;
    tf.extraRate.value = p.extraRate === "" && rates ? (rates.socialInsurance.health.averageAdditionalRate * 100).toFixed(2) : p.extraRate;
    tf.category.value = p.category; tf.mode.value = p.mode; tf.amount.value = p.amount; tf.second.checked = !!p.second;
    $("#taxPersonal").hidden = !p.german;
    syncUnder25();
    showSuggestion(p);
    renderJobSetup(p);
  }

  function row(label, value, cls) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = label; dd.textContent = value;
    if (cls) { dt.className = cls; dd.className = cls; }
    return [dt, dd];
  }

  function calcTax() {
    const msg = $("#taxMsg"), out = $("#taxResult");
    msg.textContent = "";
    const net = tf.mode.value === "net";
    $("#taxAmountLabel").textContent = net ? "Net wanted a month (€)" : "Gross a month (€)";
    const p = readTaxForm();
    store.set(taxKey(), payColumns() ? Object.assign({}, p, { jobs: {}, paySynced: true }) : p);
    syncPaySetup(p);
    paydaySig = ""; renderPaydays(); // the panel behind the dialog follows every change
    $("#taxPersonal").hidden = !p.german;
    showSuggestion(p);
    const rates = ratesByYear[new Date().getFullYear()] || Object.values(ratesByYear)[0];
    if (!rates) return;
    const amount = parseFloat(String(p.amount).replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) { out.hidden = true; return; }
    if (amount > 100000) { out.hidden = true; msg.textContent = "Enter a monthly amount up to 100,000 €."; return; }
    let r;
    try {
      const input = taxInput(p, p.category, net ? 0 : amount, p.second);
      r = net ? GermanPayroll.grossForNet(amount, input, rates) : GermanPayroll.calculate(input, rates);
    } catch (e) { out.hidden = true; msg.textContent = e.message; return; }
    const m = r.monthly;
    $("#taxNetLabel").textContent = net ? "Gross needed a month" : "Net a month";
    countTo($("#taxNet"), net ? m.gross : m.net, euro, 450);
    $("#taxRatio").textContent = net
      ? `Gives ${euro(m.net)} net. You keep ${pct(r.netRatio)} of your gross.`
      : `You keep ${pct(r.netRatio)} of your gross. ${euro(m.net * 12)} a year.`;
    const bar = $("#taxBar");
    const share = (v) => (m.gross ? Math.max(0, v / m.gross) : 0);
    bar.style.setProperty("--n-net", share(m.net));
    bar.style.setProperty("--n-tax", share(m.taxes));
    bar.style.setProperty("--n-ins", share(m.insurance));
    const dl = $("#taxRows"); dl.textContent = "";
    const add = (l, v, c) => dl.append(...row(l, v, c));
    add("Gross pay (brutto)", euro(m.gross), "strong");
    add(`Wage tax (Lohnsteuer), class ${ROMAN[r.input.taxClass - 1]}`, `− ${euro(m.wageTax)}`, "tax");
    if (m.solidarity) add("Solidarity surcharge", `− ${euro(m.solidarity)}`, "tax");
    if (r.input.church) add(`Church tax (${pct(r.details.churchRate)})`, `− ${euro(m.church)}`, "tax");
    add("Pension insurance", `− ${euro(m.pension)}`, "ins");
    if (r.appliedRules !== "minijob" && r.appliedRules !== "student") {
      add("Unemployment insurance", `− ${euro(m.unemployment)}`, "ins");
      add("Health insurance", `− ${euro(m.health)}`, "ins");
      add("Long-term care insurance", `− ${euro(m.care)}`, "ins");
    }
    add("Net pay (netto)", euro(m.net), "strong net");
    add("Your employer also pays", euro(m.employerContributions), "muted");
    const notes = $("#taxNotes"); notes.textContent = "";
    r.notes.forEach((n) => { const li = document.createElement("li"); li.textContent = n; notes.append(li); });
    $("#taxDisclaimer").textContent = `An estimate for planning, using the official ${rates.year} rules. A payslip can differ by a few euros, for example with one-off payments or allowances on your tax record.`;
    out.hidden = false;
  }

  $("#taxBtn").addEventListener("click", async () => {
    $("#taxMsg").textContent = "";
    $("#taxResult").hidden = true;
    if (!window.GermanPayroll) { toast("The tax calculator didn't load. Reload the page and try again."); return; }
    const p = taxProfile();
    fillTaxForm(p, null);
    taxDialog.showModal();
    const info = $("#taxRatesInfo");
    info.textContent = "Loading this year's rates…";
    let rates;
    try {
      rates = await ratesFor(new Date().getFullYear());
    } catch {
      info.textContent = "";
      $("#taxMsg").textContent = navigator.onLine ? "Couldn't load the tax rates. Check your connection and try again." : "You're offline and the tax rates haven't been saved on this device yet. Connect once and try again.";
      return;
    }
    const sel = tf.state;
    if (sel.options.length !== Object.keys(rates.states).length) {
      sel.textContent = "";
      Object.entries(rates.states).sort((a, b) => a[1].localeCompare(b[1], "de")).forEach(([code, name]) => sel.add(new Option(name, code)));
    }
    tf.state.value = p.state;
    if (p.extraRate === "") tf.extraRate.value = (rates.socialInsurance.health.averageAdditionalRate * 100).toFixed(2);
    const updated = isoDate(rates.updated).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" });
    info.textContent = `${rates.year} rates, updated ${updated}.` +
      (rates.offline ? " Couldn't reach the server, so this is the copy saved on this device." : "") +
      (rates.exactYear === false ? ` The ${new Date().getFullYear()} rates aren't published yet, so these are the latest available.` : "") + provisionalNote([rates.year]);
    const src = $("#taxSources"); src.textContent = "Sources:"; src.append(" ");
    rates.sources.forEach((s, i) => {
      const a = document.createElement("a");
      a.href = s.url; a.textContent = s.name; a.target = "_blank"; a.rel = "noopener noreferrer";
      src.append(a, i < rates.sources.length - 1 ? ", " : ".");
    });
    calcTax();
  });

  tf.addEventListener("input", (e) => {
    const n = e.target.name || "";
    if (n === "mode") tf.amount.value = "";
    if (e.target.dataset.k) describeJobs();
    if (n === "children") syncUnder25();
    calcTax();
  });
  tf.addEventListener("change", (e) => {
    const n = e.target.name || "";
    if (n === "mainJob" || e.target.dataset.k) { describeJobs(); calcTax(); }
  });
  tf.addEventListener("submit", (e) => e.preventDefault());
  taxDialog.addEventListener("close", () => { paydaySig = ""; setTimeout(renderPaydays, calm() ? 0 : 320); }); // once the sheet has slid away, so it slides smoothly
  $("#npSetup").addEventListener("click", () => $("#taxBtn").click());
  // Keep the panel current while on shift, and roll over at midnight.
  setInterval(() => {
    if (!settings || document.hidden) return;
    const stale = Date.now() - lastPayRender > (settings.active_start ? 10000 : 300000);
    if (stale) renderPaydays();
  }, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderPaydays(); });
  // Rates that came from this device's copy are fetched fresh once there's a connection again.
  window.addEventListener("online", () => {
    Object.keys(ratesByYear).forEach((y) => { if (ratesByYear[y].offline) delete ratesByYear[y]; });
    if (appOpen) renderPaydays();
  });

  /* ---------------- sign-in alerts ---------------- */
  // The server records when the account last signed in, on any device. This device remembers its own
  // sign-ins, so a newer one it didn't make means someone signed in somewhere else, and you're told.
  const signInKey = (id) => `punchcard.mySignIn.${id}`;
  let ownSignIn = false;     // true while this device is signing in
  let lastSignInAt = null;
  function checkSignIns(u) {
    if (!u || !u.last_sign_in_at || !user || u.id !== user.id) return;
    lastSignInAt = u.last_sign_in_at;
    const mine = store.get(signInKey(u.id));
    if (ownSignIn || !mine) { store.set(signInKey(u.id), u.last_sign_in_at); ownSignIn = false; $("#signInAlert").hidden = true; return; }
    if (Date.parse(u.last_sign_in_at) > Date.parse(mine) + 1000) {
      $("#signInAlertMsg").textContent = `Someone signed in to your account on another device or browser on ${new Date(u.last_sign_in_at).toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" })}.`;
      $("#signInAlert").hidden = false;
    }
  }
  $("#signInAlertOk").addEventListener("click", () => {
    if (user && lastSignInAt) store.set(signInKey(user.id), lastSignInAt);
    $("#signInAlert").hidden = true;
    toast("Thanks. We'll tell you about the next new sign-in.");
  });
  $("#signInAlertReview").addEventListener("click", () => {
    $("#settingsBtn").click();
    setTimeout(() => { const t = $("#signOutAllBtn"); t.scrollIntoView({ block: "center" }); t.focus(); }, 80);
  });

  /* ---------------- hide amounts ("Beträge ausblenden") ---------------- */
  // For checking your shifts with people around: every amount is blurred until you tap the eye again.
  // Remembered on this device only.
  const hideKey = "punchcard.hideAmounts";
  function applyHide(on) {
    document.body.classList.toggle("hide-amounts", on);
    const b = $("#hideAmountsBtn");
    b.setAttribute("aria-pressed", String(on));
    const label = on ? "Show amounts" : "Hide amounts";
    b.setAttribute("aria-label", label); b.title = label;
  }
  applyHide(store.get(hideKey) === true);
  $("#hideAmountsBtn").addEventListener("click", () => {
    const on = !document.body.classList.contains("hide-amounts");
    store.set(hideKey, on); applyHide(on); buzz();
    play($("#hideAmountsBtn"), [{ transform: "scaleY(.2)" }, { transform: "none" }], { duration: 320, easing: SPRING });
    toast(on ? "Amounts hidden on this device." : "Amounts shown.");
  });

  /* ---------------- dock (phone navigation) ---------------- */
  const dockLinks = [...document.querySelectorAll(".dock [data-dock]")];
  dockLinks.forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault(); // no #hash in the address: the sign-in links use it
    const behavior = calm() ? "auto" : "smooth";
    if (a.dataset.dock === "top") scrollTo({ top: 0, behavior }); else document.getElementById(a.dataset.dock).scrollIntoView({ behavior, block: "start" });
    dockTo(a); buzz();
  }));
  function dockTo(a) {
    dockLinks.forEach((x) => x.setAttribute("aria-current", String(x === a)));
    $(".dock").style.setProperty("--at", dockLinks.indexOf(a)); // the marker slides there
  }
  if ("IntersectionObserver" in window) {
    // You are where the last section begins that has reached the upper part of the screen. At the very end, it's the last one.
    let waiting = false;
    const where = () => {
      waiting = false;
      if (!appOpen) return;
      const line = innerHeight * .42, end = scrollY > 40 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const at = end ? dockLinks[dockLinks.length - 1] : dockLinks.filter((a, i) => !i || (scrollY > 40 && document.getElementById(a.dataset.dock).getBoundingClientRect().top < line)).pop();
      if (at.getAttribute("aria-current") !== "true") dockTo(at);
    };
    addEventListener("scroll", () => { if (!waiting) { waiting = true; requestAnimationFrame(where); } }, { passive: true });
    // Panels rise as you scroll to them, once. They're never hidden beforehand, so nothing can stay invisible.
    const rise = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting || !appOpen) return;
      rise.unobserve(en.target);
      if ($("#app").classList.contains("boot")) return;
      play(en.target, [{ opacity: .2, transform: "translateY(26px)" }, { opacity: 1, transform: "none" }], { duration: 620 });
      if (en.target.id === "trend") growBars();
      if (en.target.id === "shifts") stagger($("#shiftList").children, { delay: 80 });
      if (en.target.id === "limits") en.target.querySelectorAll(".meter i").forEach((i) => play(i, [{ transform: "scaleX(0)" }, { transform: i.style.transform }], { duration: 900 }));
    }), { rootMargin: "0px 0px -6% 0px" });
    ["month", "earn", "spend", "slips", "cats", "paydays", "limits", "trend", "shifts"].forEach((id) => rise.observe(document.getElementById(id)));
  }

  /* ---------------- reminders (Android and iPhone app) ---------------- */
  // A website can't wake your phone at a set time, so reminders are a feature of the installed app.
  // They're scheduled on the phone itself: nothing is sent to a server, and they work offline.
  //  - Payday: 9:00 on each upcoming payday, with the expected amount.
  //  - Still clocked in: after REMIND_CLOCK_H hours on the clock, in case you forgot to clock out.
  const REMIND_CLOCK_H = 10;
  const notes = DEMO ? null : plugin("LocalNotifications");
  const remindKey = () => `punchcard.reminders.${user ? user.id : "anon"}`;
  let nextPays = [];      // filled by renderNextPay
  let remindSig = null;
  let remindAsked = false;
  const remindersOn = () => !!(notes && user && store.get(remindKey()) === true);

  async function syncReminders() {
    if (!notes || !user || !settings) return;
    const on = remindersOn();
    const today = ymd(new Date());
    const pays = on ? nextPays.filter((p) => p.day >= today) : [];
    const bills = on && MONEY() ? MONEY().reminders() : [];
    const clock = on && settings.active_start ? { start: settings.active_start, job: (jobById(settings.active_job_id) || {}).name || "" } : null;
    const sig = JSON.stringify([on, LANG, settings.currency, pays, clock, bills]);
    if (sig === remindSig) return;
    remindSig = sig;
    try {
      const pending = await notes.getPending();
      if (pending && pending.notifications && pending.notifications.length) {
        await notes.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      }
      if (!on) return;
      const list = [];
      const now = Date.now();
      // One reminder per payday, even when two jobs pay on the same day.
      const byDay = new Map();
      pays.forEach((p) => { const d = byDay.get(p.day) || { day: p.day, jobs: [], amount: 0, net: true }; d.jobs.push(p.job); d.amount += p.amount; d.net = d.net && p.net; byDay.set(p.day, d); });
      [...byDay.values()].slice(0, 20).forEach((d, i) => {
        const at = parseYmd(d.day); at.setHours(9, 0, 0, 0);
        if (at.getTime() <= now) return;
        const from = d.jobs.join(LANG === "de" ? " und " : " and ");
        list.push({
          id: 1000 + i,
          title: LANG === "de" ? "Zahltag" : "Payday",
          body: LANG === "de"
            ? `Heute sollten etwa ${money(d.amount)}${d.net ? "" : " brutto"} von ${from} auf Ihrem Konto ankommen.`
            : `About ${money(d.amount)}${d.net ? "" : " gross"} from ${from} should reach your bank account today.`,
          schedule: { at, allowWhileIdle: true },
        });
      });
      bills.slice(0, 20).forEach((n, i) => list.push({ id: 2000 + i, title: n.title, body: n.body, schedule: { at: new Date(n.at), allowWhileIdle: true } }));
      if (clock) {
        const at = new Date(new Date(clock.start).getTime() + REMIND_CLOCK_H * 3600000);
        if (at.getTime() > now) {
          const where = clock.job ? (LANG === "de" ? ` bei ${clock.job}` : ` at ${clock.job}`) : "";
          list.push({
            id: 1,
            title: LANG === "de" ? "Noch eingestempelt?" : "Still clocked in?",
            body: LANG === "de"
              ? `Sie sind seit ${REMIND_CLOCK_H} Stunden${where} eingestempelt. Öffnen Sie Verdiento, um auszustempeln oder die Zeiten zu korrigieren.`
              : `You've been clocked in${where} for ${REMIND_CLOCK_H} hours. Open Verdiento to clock out or fix the times.`,
            schedule: { at, allowWhileIdle: true },
          });
        }
      }
      if (list.length) await notes.schedule({ notifications: list });
    } catch { remindSig = null; /* try again on the next change */ }
  }

  // Signing out or deleting the account removes this phone's reminders.
  function cancelReminders() {
    nextPays = []; remindSig = null;
    if (!notes) return;
    notes.getPending().then((p) => p && p.notifications && p.notifications.length
      && notes.cancel({ notifications: p.notifications.map((n) => ({ id: n.id })) })).catch(() => {});
  }

  async function setReminders(on) {
    if (!notes || !user) return false;
    if (on) {
      let perm = null;
      try { perm = await notes.checkPermissions(); } catch {}
      if (!perm || perm.display !== "granted") {
        try { perm = await notes.requestPermissions(); } catch { perm = null; }
      }
      if (!perm || perm.display !== "granted") {
        store.set(remindKey(), false);
        renderReminders();
        return false;
      }
    }
    store.set(remindKey(), !!on);
    remindSig = null;
    renderReminders();
    syncReminders();
    return true;
  }

  function renderReminders() {
    const row = $("#remindRow");
    if (!row) return;
    row.hidden = !notes;
    if (!notes) return;
    const on = remindersOn();
    $("#remindStatus").innerHTML = on
      ? '<span class="on">On.</span> A reminder on each payday at 9:00, and one if you\'re still clocked in after 10 hours.'
      : "Off. Get a reminder on each payday, and one if you forget to clock out.";
    $("#remindBtn").textContent = on ? "Turn off" : "Turn on";
  }
  if ($("#remindBtn")) $("#remindBtn").addEventListener("click", async () => {
    const want = !remindersOn();
    const ok = await setReminders(want);
    if (want && !ok) toast("Notifications are off for Verdiento. Turn them on in your phone's settings, then try again.");
  });

  // The first time you use the app, offer reminders once (the phone itself asks for permission).
  async function offerReminders() {
    if (!notes || !user || remindAsked || store.get(remindKey()) !== null) return;
    remindAsked = true;
    await setReminders(true);
  }

  /* ---------------- settings ---------------- */
  const settingsDialog = $("#settingsDialog");
  const sf = $("#settingsForm");

  $("#settingsBtn").addEventListener("click", () => {
    play($("#settingsBtn svg"), [{ transform: "none" }, { transform: "rotate(120deg)" }], { duration: 600 });
    sf.name.value = (settings && settings.name) || "";
    sf.currency.value = (settings && settings.currency) || guessCurrency();
    fillJobEditor(sf, activeJobs());
    $("#jobsMsg").textContent = "";
    sf.newPass.value = ""; sf.curPass.value = ""; sf.curCode.value = "";
    $("#accountEmail").textContent = `Signed in as ${user.email}`;
    $("#lastSignIn").hidden = !lastSignInAt;
    if (lastSignInAt) $("#lastSignIn").textContent = `Last sign-in to your account: ${new Date(lastSignInAt).toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" })}`;
    $("#settingsMsg").textContent = "";
    resetMeters();
    renderSecurity();
    settingsDialog.showModal();
    if (navigator.onLine) verifiedTotp().then((f) => { mfaOn = !!f; renderSecurity(); }).catch(() => {});
  });

  function renderSecurity() {
    renderReminders();
    $("#curCodeRow").hidden = !mfaOn;
    const st = $("#mfaStatus"), btn = $("#mfaBtn");
    st.innerHTML = mfaOn
      ? '<span class="on">On.</span> Signing in on a new device needs a code from your authenticator app as well as your password.'
      : "Off. Turn it on so a stolen or guessed password alone can't get into your account.";
    btn.textContent = mfaOn ? "Turn off" : "Turn on";
    btn.disabled = false;
    lockSupported().then((ok) => {
      $("#lockRow").hidden = !ok || !!DEMO;
      const on = !!(user && store.get(lockKey()));
      $("#lockStatus").innerHTML = on
        ? '<span class="on">On for this device.</span> Face ID, Touch ID or your passcode is needed when you come back after a minute away.'
        : "Off. Ask for Face ID, Touch ID or your passcode when you come back to the app on this device.";
      $("#lockBtn").textContent = on ? "Turn off" : "Turn on";
    });
  }

  sf.addEventListener("submit", (e) => {
    e.preventDefault();
    let list;
    try { list = readJobEditor(sf); }
    catch (err) { $("#jobsMsg").textContent = err.friendly ? err.message : "Something went wrong. Try again."; $("#jobsMsg").scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    const removed = activeJobs().filter((o) => !list.some((j) => j.id === o.id));
    if (removed.length && !confirm(`Remove ${removed.map((j) => j.name).join(" and ")}? Past shifts there stay in your history.`)) return;
    queue(...jobOps(list),
      { table: "settings", op: "upsert", row: settingsPatch({ name: sf.name.value.trim().slice(0, 60), rate: list[0].rate, currency: sf.currency.value }) });
    clockPickSig = ""; // redraw the clock-in chips with the new jobs
    renderClock();
    settingsDialog.close();
    toast("Settings saved.");
  });

  // Sensitive changes need the current password, so someone holding an unlocked phone can't take over the account.
  // With two-step sign-in on, the authenticator code is needed as well.
  async function checkCurrentPassword() {
    const cur = sf.curPass.value;
    if (!cur) fail("Enter your current password first.");
    if (!navigator.onLine) fail("You need a connection to do this.");
    const code = sf.curCode.value.replace(/\D/g, "");
    if (mfaOn && !/^\d{6}$/.test(code)) fail("Enter the 6-digit code from your authenticator app as well.");
    const wait = Math.ceil((guard.until - Date.now()) / 1000);
    if (wait > 0) fail(`Too many wrong passwords. Wait ${wait} seconds, then try again.`);
    ownSignIn = true;
    const { error } = await sb.auth.signInWithPassword({ email: user.email, password: cur });
    if (!error) sb.auth.getUser().then((r) => checkSignIns(r.data && r.data.user)).catch(() => {});
    if (error) {
      ownSignIn = false;
      if (/invalid login/i.test(error.message || "")) {
        guard.n++;
        if (guard.n >= 5) guard.until = Date.now() + Math.min(300, 30 * 2 ** (guard.n - 5)) * 1000;
        saveGuard();
        fail("Your current password isn't right.");
      }
      fail(friendlyAuthError(error));
    }
    guard.n = 0; guard.until = 0; saveGuard();
    // Signing in again resets the session to "password only"; finish the second step straight away.
    if (await needsMfa()) {
      const factor = await verifiedTotp();
      if (factor) {
        try { await verifyTotp(factor.id, code); }
        catch {
          settingsDialog.close();
          const u = user;
          showMfa(() => startSession(u), "That authenticator code wasn't right. Enter the code showing now to keep using Verdiento.");
          fail("That authenticator code wasn't right.");
        }
      }
    }
    sf.curCode.value = "";
  }
  async function busyButton(btn, label, fn) {
    const msg = $("#settingsMsg"), was = btn.textContent;
    btn.disabled = true; btn.textContent = label; msg.textContent = "";
    btn.classList.add("busy");
    try { await fn(); }
    catch (e) { msg.textContent = e.message || "Something went wrong. Try again."; msg.scrollIntoView({ block: "nearest" }); shake(msg); }
    finally { btn.disabled = false; btn.textContent = was; btn.classList.remove("busy"); }
  }

  $("#changePassBtn").addEventListener("click", (e) => busyButton(e.currentTarget, "Changing…", async () => {
    const pw = sf.newPass.value;
    if (pw === sf.curPass.value) fail("The new password is the same as the current one.");
    await checkNewPassword(pw, undefined, user.email);
    await checkCurrentPassword();
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) fail(friendlyAuthError(error));
    sf.newPass.value = ""; sf.curPass.value = ""; resetMeters();
    if (confirm("Password changed. Sign out your other devices too? Anyone signed in with the old password will be signed out. This device stays signed in.")) {
      try { await sb.auth.signOut({ scope: "others" }); } catch {}
      toast("Password changed. Your other devices are signed out.");
    } else {
      toast("Password changed.");
    }
  }));

  /* ---------------- two-step sign-in: turn on / off ---------------- */
  const mfaDialog = $("#mfaDialog"), mef = $("#mfaEnrollForm");
  let enrolling = null; // factor id waiting for its first code
  $("#mfaBtn").addEventListener("click", (e) => busyButton(e.currentTarget, "Checking…", async () => {
    await checkCurrentPassword();
    if (mfaOn) {
      if (!confirm("Turn off two-step sign-in? Your password alone will be enough to sign in again.")) return;
      const factor = await verifiedTotp();
      if (factor) {
        const { error } = await sb.auth.mfa.unenroll({ factorId: factor.id });
        if (error) fail(friendlyAuthError(error));
      }
      try { await sb.auth.refreshSession(); } catch {}
      mfaOn = false; renderSecurity(); sf.curPass.value = "";
      toast("Two-step sign-in is off.");
      return;
    }
    // Clear out any half-finished setup first.
    const { data: list } = await sb.auth.mfa.listFactors();
    for (const x of (list && list.all) || []) {
      if (x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id }).catch(() => {});
    }
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Verdiento ${new Date().toISOString().slice(0, 16)}`, issuer: "Verdiento" });
    if (error) fail(friendlyAuthError(error));
    enrolling = data.id;
    $("#mfaQr").src = data.totp.qr_code;
    $("#mfaSecret").textContent = data.totp.secret.replace(/(.{4})/g, "$1 ").trim();
    $("#mfaUri").href = /^otpauth:\/\//.test(data.totp.uri) ? data.totp.uri : "#";
    mef.code.value = ""; $(".error", mef).textContent = "";
    sf.curPass.value = "";
    mfaDialog.showModal();
  }));
  $("#copySecretBtn").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("#mfaSecret").textContent.replace(/\s/g, "")); toast("Key copied. Paste it into your authenticator app."); }
    catch { toast("Couldn't copy. Select the key and copy it by hand."); }
  });
  mef.addEventListener("submit", (e) => {
    e.preventDefault();
    withBusy(mef, "Checking…", async () => {
      await verifyTotp(enrolling, mef.code.value);
      enrolling = null; mfaOn = true;
      mfaDialog.close();
      renderSecurity();
      toast("Two-step sign-in is on. New sign-ins will ask for your authenticator code.");
    });
  });
  mfaDialog.addEventListener("close", () => {
    if (enrolling) { sb.auth.mfa.unenroll({ factorId: enrolling }).catch(() => {}); enrolling = null; } // cancelled
    $("#mfaQr").removeAttribute("src");
    $("#mfaSecret").textContent = "";
  });

  /* ---------------- app lock (Face ID / Touch ID / passcode) ----------------
     Uses the device's own screen lock through WebAuthn. Nothing leaves the device:
     it only proves the person holding the phone can unlock it. */
  const LOCK_AFTER_MS = 60 * 1000;
  const lockKey = () => `punchcard.lock.${user.id}`;
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  let lockOk = null;
  const bio = plugin("NativeBiometric");
  async function lockSupported() {
    if (lockOk === null && bio) {
      try { lockOk = !!(await bio.isAvailable({ useFallback: true })).isAvailable; } catch { lockOk = false; }
    }
    if (lockOk === null) {
      try { lockOk = !!(window.PublicKeyCredential && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
      catch { lockOk = false; }
    }
    return lockOk;
  }
  const lockOn = () => !!(user && store.get(lockKey()));
  async function proveItsYou() {
    if (bio) {
      const T = (x) => (window.PaydialI18n ? window.PaydialI18n.t(x) : x);
      await bio.verifyIdentity({ reason: T("Unlock Verdiento"), title: T("Unlock Verdiento"), negativeButtonText: T("Cancel"), useFallback: true });
      return;
    }
    const l = store.get(lockKey());
    await navigator.credentials.get({ publicKey: {
      challenge: rand(32), timeout: 60000, userVerification: "required",
      allowCredentials: [{ type: "public-key", id: unb64(l.id), transports: ["internal"] }],
    } });
  }
  function lockScreen() {
    if (!lockOn()) return;
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    $("#unlockMsg").textContent = "";
    $("#appLock").hidden = false;
    $("#app").inert = true;
    if (!isIOS) setTimeout(() => $("#unlockBtn").focus(), 30);
  }
  function unlockScreen() {
    $("#appLock").hidden = true;
    $("#app").inert = false;
    document.body.classList.remove("shield");
  }
  $("#unlockBtn").addEventListener("click", async () => {
    try { await proveItsYou(); unlockScreen(); if (appOpen) { flush(); refresh(); renderClock(); openShortcut(); } }
    catch { $("#unlockMsg").textContent = "Couldn't confirm it's you. Try again, or sign out and sign in with your password."; shake($("#unlockMsg")); }
  });
  $("#lockSignOut").addEventListener("click", () => signOut());
  $("#lockBtn").addEventListener("click", (e) => busyButton(e.currentTarget, "Waiting…", async () => {
    if (lockOn()) {
      try { await proveItsYou(); } catch { fail("Couldn't confirm it's you, so app lock stays on."); }
      store.del(lockKey());
      renderSecurity();
      toast("App lock is off on this device.");
      return;
    }
    if (bio) {
      try { await proveItsYou(); } catch { fail("App lock wasn't turned on. Try again and confirm with Face ID, Touch ID or your passcode."); }
      store.set(lockKey(), { native: true });
      renderSecurity();
      toast("App lock is on. You'll unlock Verdiento when you come back to it.");
      return;
    }
    let cred;
    try {
      cred = await navigator.credentials.create({ publicKey: {
        rp: { name: "Verdiento" },
        user: { id: rand(16), name: user.email, displayName: "Verdiento app lock" },
        challenge: rand(32), timeout: 60000, attestation: "none",
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      } });
    } catch { fail("App lock wasn't turned on. Try again and confirm with Face ID, Touch ID or your passcode."); }
    store.set(lockKey(), { id: b64(cred.rawId) });
    renderSecurity();
    toast("App lock is on. You'll unlock Verdiento when you come back to it.");
  }));
  // Background: blur the app (so the app switcher can't show your shifts) and lock after a minute away.
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (!appOpen || !lockOn()) return;
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); document.body.classList.add("shield"); }
    else {
      document.body.classList.remove("shield");
      if (Date.now() - hiddenAt >= LOCK_AFTER_MS) lockScreen();
    }
  });

  // Open but untouched, on a desk or in a café: lock as well.
  const LOCK_IDLE_MS = 5 * 60 * 1000; let touchedAt = Date.now();
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach((ev) => addEventListener(ev, () => { touchedAt = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (appOpen && $("#appLock").hidden && lockOn() && Date.now() - touchedAt >= LOCK_IDLE_MS) lockScreen(); }, 15000);

  $("#deleteAccountBtn").addEventListener("click", (e) => busyButton(e.currentTarget, "Deleting…", async () => {
    await checkCurrentPassword();
    if (!confirm(`Delete your account and all ${shifts.length} shift(s) for good? This can't be undone. Export a CSV first if you want a copy.`)) return;
    // Invoices have to be kept for eight years, and these exist nowhere else.
    const own = INV() ? INV().count() : 0;
    if (own && !confirm(`${own} invoice(s) are kept on this device only and will be deleted too. The law asks you to keep invoices for eight years. Have you saved them as PDFs?`)) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) fail(`Couldn't delete the account: ${error.message}`);
    settingsDialog.close();
    store.del(lockKey());
    if (INV()) INV().forget(user.id);
    const gone = user.id, box = safe; safe = null;
    if (box) { await box.destroy().catch(() => {}); box.close(); }
    if (MONEY()) await MONEY().forget(gone).catch(() => {});
    clearLocal();
    try { await sb.auth.signOut(); } catch {}
    showScreen("signInForm", "Your account and all its shifts have been deleted.");
  }));

  async function deliver(name, text, type) {
    // In the phone app: write the file and open the system's share sheet (save, mail, print, …).
    const fs = plugin("Filesystem"), share = plugin("Share");
    if (IS_APP && fs && share) {
      try {
        const { uri } = await fs.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" });
        await share.share({ title: name, files: [uri] });
      } catch (e) { if (!/cancel/i.test((e && e.message) || "")) toast("Couldn't share the file. Try again."); }
      return;
    }
    const file = new File([text], name, { type });
    // On iPhone the share sheet is the reliable way to save a file (Save to Files, AirDrop, Mail).
    if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); } catch {}
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const csvCell = (c) => {
    let v = String(c);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // stop spreadsheets treating a note as a formula
    return `"${v.replace(/"/g, '""')}"`;
  };
  $("#exportCsvBtn").addEventListener("click", () => {
    // German Excel expects ";" between columns and a decimal comma; otherwise everything lands in one column.
    const de = LANG === "de", num = (v) => (de ? String(v).replace(".", ",") : v);
    const rows = [de ? ["Datum", "Job", "Beginn", "Ende", "Pause (Min.)", "Stunden", "Stundenlohn", "Lohn", "Notiz"] : ["Date", "Job", "Start", "End", "Break (min)", "Hours", "Rate", "Pay", "Note"]];
    const list = monthShifts();
    list.forEach((s) => rows.push([s.date, (jobById(s.jobId) || {}).name || "", s.start, s.end, s.breakMin, num(rawHours(shiftHours(s))), num(s.rate), num(shiftPay(s).toFixed(2)), s.note || ""]));
    rows.push([de ? "Summe" : "Total", "", "", "", "", num(rawHours(list.reduce((a, s) => a + shiftHours(s), 0))), "", num(list.reduce((a, s) => a + shiftPay(s), 0).toFixed(2)), ""]);
    deliver(`shifts-${view.getFullYear()}-${pad(view.getMonth() + 1)}.csv`, "﻿" + rows.map((r) => r.map(csvCell).join(de ? ";" : ",")).join("\r\n"), "text/csv");
  });

  /* ----- calendar file: paydays for the next six months, and shifts you've planned ----- */
  $("#exportIcsBtn").addEventListener("click", () => {
    if (!window.GermanPayroll) { toast("The tax calculator didn't load. Reload the page and try again."); return; }
    const de = LANG === "de", p = taxProfile(), today = ymd(new Date()), day = (s) => s.replace(/-/g, "");
    const text = (s) => String(s).replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
    const next = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
    const events = [];
    activeJobs().forEach((j) => {
      let at = today;
      for (let i = 0; i < 6; i++) {
        const per = GermanPayroll.payPeriod(at, jobSetup(p, j.id));
        if (per.payday >= today) events.push([`UID:pay-${j.id}-${per.start}@paydial`, `DTSTART;VALUE=DATE:${day(per.payday)}`, `DTEND;VALUE=DATE:${day(next(per.payday, 1))}`,
          `SUMMARY:${text(`${de ? "Zahltag" : "Payday"}: ${j.name}`)}`, `DESCRIPTION:${text(`${de ? "Zeitraum" : "Pay period"} ${shortDate(per.start)} – ${shortDate(per.end)}`)}`, "TRANSP:TRANSPARENT"]);
        at = next(per.end, 1);
      }
    });
    shifts.filter((s) => s.date > today).forEach((s) => {
      const j = jobById(s.jobId), over = toMin(s.end) <= toMin(s.start);
      events.push([`UID:shift-${s.id}@paydial`, `DTSTART:${day(s.date)}T${s.start.replace(":", "")}00`, `DTEND:${day(over ? next(s.date, 1) : s.date)}T${s.end.replace(":", "")}00`,
        `SUMMARY:${text(`${de ? "Schicht" : "Shift"}${j ? `: ${j.name}` : ""}`)}`, ...(s.note ? [`DESCRIPTION:${text(s.note)}`] : [])]);
    });
    // Calendar files allow 75 bytes a line; longer ones continue on the next line after a space.
    const fold = (line) => { let out = "", n = 0; for (const c of line) { const b = new TextEncoder().encode(c).length; if (n + b > 73) { out += "\r\n "; n = 1; } out += c; n += b; } return out; };
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Verdiento//Verdiento//DE", "CALSCALE:GREGORIAN",
      ...events.flatMap((e) => ["BEGIN:VEVENT", `DTSTAMP:${stamp}`, ...e, "END:VEVENT"]), "END:VCALENDAR"];
    deliver(de ? "verdiento-zahltage.ics" : "verdiento-paydays.ics", lines.map(fold).join("\r\n") + "\r\n", "text/calendar");
  });

  /* ----- timesheet to print or save as PDF (Stundenzettel) ----- */
  // Start, end, break and length of each day, as German law asks employers to record for minijobs (§ 17 MiLoG).
  $("#printSheetBtn").hidden = IS_APP; // the phone apps have no print dialog; there, share the CSV
  $("#printSheetBtn").addEventListener("click", () => {
    const list = monthShifts(), box = $("#print");
    if (!list.length) { toast("No shifts in the month you're looking at."); return; }
    const el = (tag, txt, own) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (own) e.setAttribute("translate", "no"); return e; };
    box.textContent = "";
    const groups = new Map();
    list.forEach((s) => { const j = jobById(s.jobId), k = j ? j.id : ""; if (!groups.has(k)) groups.set(k, { j, list: [] }); groups.get(k).list.push(s); });
    groups.forEach(({ j, list: rows }) => {
      const sec = el("section");
      sec.append(el("h1", "Timesheet"));
      const head = el("dl");
      [["Name", settings.name || "________________"], ["Employer", j ? j.name : "–"], ["Month", fmtDate(view, { month: "long", year: "numeric" })]].forEach(([a, b]) => head.append(el("dt", a), el("dd", b, true)));
      const table = el("table"), thead = el("thead"), tr = el("tr"), body = el("tbody");
      ["Date", "Start", "End", "Break", "Hours", "Note"].forEach((h) => { const th = el("th", h); th.scope = "col"; tr.append(th); });
      thead.append(tr);
      rows.forEach((s) => { const r = el("tr"); [fmtDate(parseYmd(s.date), { weekday: "short", day: "2-digit", month: "2-digit" }), s.start, s.end, `${s.breakMin} min`, hoursLabel(shiftHours(s)), s.note].forEach((v) => r.append(el("td", v, true))); body.append(r); });
      const sum = el("tr"), lab = el("th", "Total hours"), n = el("td", hoursLabel(rows.reduce((a, s) => a + shiftHours(s), 0)), true);
      lab.colSpan = 4; lab.scope = "row"; sum.append(lab, n, el("td")); body.append(sum);
      table.append(thead, body);
      const sign = el("div"); sign.className = "sign";
      sign.append(el("span", "Date, employee's signature"), el("span", "Date, employer's signature"));
      sec.append(head, table, sign);
      box.append(sec);
    });
    settingsDialog.close();
    setTimeout(() => window.print(), 350); // once the sheet has closed and the labels are translated
  });

  /* ----- shortcuts on the app icon (long press) ----- */
  function openShortcut() {
    const want = new URLSearchParams(location.search).get("do");
    if (!want || !$("#appLock").hidden) return;
    history.replaceState(null, "", location.pathname);
    // Opens a screen only. A link from elsewhere must never be able to change anything.
    if (want === "log") setTimeout(() => { if (appOpen && !document.querySelector("dialog[open]")) $("#addShiftBtn").click(); }, 350);
    if (want === "money") setTimeout(() => $("#money").scrollIntoView({ behavior: calm() ? "auto" : "smooth" }), 600);
    if (want === "paydays") setTimeout(() => $("#paydays").scrollIntoView({ behavior: calm() ? "auto" : "smooth" }), 600);
  }

  /* ---------------- keep in sync ---------------- */
  window.addEventListener("online", async () => {
    if (!user || !sb) return;
    if (!authed) {
      // Started offline: confirm the login before sending anything.
      let session = null;
      try { ({ data: { session } } = await sb.auth.getSession()); } catch {}
      if (!session || session.user.id !== user.id) {
        user = null; authed = false;
        showScreen("signInForm", "You're back online. Sign in again to sync the changes on this device.");
        return;
      }
      authed = true;
    }
    flush(); refresh(); subscribe();
  });
  window.addEventListener("offline", () => { if (appOpen) setSync("offline"); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && user && appOpen) { flush(); refresh(); renderClock(); }
  });

  /* ---------------- phone app shell ---------------- */
  if (IS_APP) {
    document.documentElement.classList.add("native");
    const app = plugin("App");
    // Android back button: close the open sheet first, then leave the app in the background.
    if (app) app.addListener("backButton", () => {
      const open = [...document.querySelectorAll("dialog[open]")].pop();
      if (open) { open.close(); return; }
      if (app.minimizeApp) app.minimizeApp(); else app.exitApp();
    });
    // Coming back to the app: same as returning to the browser tab.
    if (app) app.addListener("resume", () => { if (user && appOpen) { flush(); refresh(); renderClock(); renderPaydays(); } });
    // The app switcher shows a cover instead of your pay, on every screen, whether or not app lock is on.
    const ps = plugin("PrivacyScreen");
    if (ps) ps.enable({ android: { privacyModeOnActivityHidden: "splash", preventScreenshots: false, dimBackground: false }, ios: { blurEffect: "dark" } }).catch(() => {});
    const bar = plugin("StatusBar");
    if (bar) {
      const light = document.documentElement.dataset.theme === "light"; // theme.js keeps it right when you switch
      bar.setStyle({ style: light ? "LIGHT" : "DARK" }).catch(() => {});
      bar.setBackgroundColor({ color: light ? "#F3F3F3" : "#000000" }).catch(() => {});
    }
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    fillCurrencies();
    if (!IS_APP && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      const had = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register("sw.js").catch(() => {});
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (had) toast("A new version of Verdiento is ready.", { label: "Reload", run: () => location.reload() });
      });
    }
    const configured = cfg.supabaseUrl && cfg.supabaseAnonKey && !/YOUR-/.test(cfg.supabaseUrl + cfg.supabaseAnonKey);
    if (!configured) { showScreen("notConfigured"); return; }
    if (!window.supabase) { showScreen("loadFailed"); return; }

    sb = DEMO ? DEMO.client() : window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
        ...(NS !== "punchcard" ? { storageKey: NS + "-auth" } : {}) },
      // Give up on a request after 20 seconds (it's kept and sent again), so a dead connection can't block saving.
      global: { fetch: (url, o = {}) => fetch(url, o.signal || !AbortSignal.timeout ? o : { ...o, signal: AbortSignal.timeout(20000) }) },
    });
    sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") { recovering = true; showScreen("newPassForm"); return; }
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && user && session && session.user.id === user.id) {
        authed = true; setTimeout(flush, 0); return; // not inside this callback: Supabase holds a lock while it runs
      }
      if (event === "SIGNED_OUT" && user) {
        // Signed out from elsewhere (e.g. "Sign out everywhere" after losing this phone):
        // remove this device's copy of the shifts. Only unsynced changes are kept, so they can
        // go up after you sign back in.
        store.del(cacheKey());
        if (!outbox.length) store.del(outboxKey());
        cancelReminders();
        if (channel) { try { sb.removeChannel(channel); } catch {} channel = null; }
        user = null; authed = false; settings = null; shifts = []; jobs = []; failed = []; mfaOn = false;
        $("#failBar").hidden = true;
        unlockScreen();
        showScreen("signInForm", "You've been signed out. Sign in again to continue.");
      }
    });

    let session = null;
    try { ({ data: { session } } = await sb.auth.getSession()); } catch {}
    if (recovering) { showScreen("newPassForm"); return; }
    if (session) {
      if (await needsMfa()) { showMfa(() => startSession(session.user), "Enter the 6-digit code from your authenticator app to finish signing in."); return; }
      lockOnOpen = true; // reopening a saved session: app lock applies
      await startSession(session.user);
      return;
    }

    // No live session. With no signal, open from this device's copy so you can still clock in.
    const last = store.get("punchcard.lastUser");
    if (last && !navigator.onLine) { lockOnOpen = true; await startSession(last, { offline: true }); return; }
    showScreen("signInForm");
  }

  /* ---------------- for the assistant (assistant.js) ---------------- */
  // Facts are ready-made texts shown on this device; the assistant never sends them anywhere.
  window.PaydialApp = {
    store,
    user: () => (user ? user.id : ""),
    signedIn: () => !!user && authed && !DEMO,
    // For the invoices (invoice.js).
    work: () => ({ jobs: activeJobs().map((j) => ({ id: j.id, name: j.name, color: jobColor(j) })), shifts: shifts.map((s) => ({ id: s.id, jobId: s.jobId, date: s.date, start: s.start, end: s.end, rate: Number(s.rate) || 0, hours: Math.round(shiftHours(s) * 100) / 100, cents: Math.round(shiftPay(s) * 100) })) }),
    toast: (m, action) => toast(m, action),
    redraw: () => renderPaydays(),
    // For spending, bank statements and payslips (money.js).
    ns: NS, pays: paysBetween, takeFromSlip, rates: (y) => ratesFor(y), deliver, csvCell, notes, buzz, plugin,
    german: () => taxProfile().german, currency: () => (settings && settings.currency) || "EUR",
    payInput(id, gross) { const p = taxProfile(); return jobInput(p, id, jobSetup(p, id).category, gross, p.mainJob === id); },
    period: (id, day) => GermanPayroll.payPeriod(day, jobSetup(taxProfile(), id)),
    remind: () => syncReminders(),
    // For the security check (plan.js), and after a backup was restored (money.js).
    async safety() { const can = await lockSupported(); return { mfa: mfaOn, lock: lockOn(), lockCan: can, open: () => { const d = $("#moneyDialog"); if (d.open) d.close(); $("#settingsBtn").click(); setTimeout(() => { const b = $("#mfaBtn"); b.scrollIntoView({ block: "center" }); }, 80); } }; },
    renew: () => { paydaySig = ""; renderPaydays(); if (window.PaydialInvoices) window.PaydialInvoices.render(); },
    open: () => appOpen && !!user && $("#appLock").hidden,
    token: async () => (await sb.auth.getSession()).data.session.access_token,
    facts() {
      if (!user || !appOpen || !settings) return null;
      const now = new Date(), month = ymd(now).slice(0, 7), mon = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
      const own = shifts.filter((s) => s.date.startsWith(month)), sum = (l, f) => l.reduce((a, s) => a + f(s), 0);
      const up = nextPays.filter((p) => p.day >= ymd(now)), same = up.filter((p) => p.day === up[0].day);
      return {
        month: fmtDate(now, { month: "long" }), earned: money(sum(own, shiftPay)), hours: hoursLabel(sum(own, shiftHours)), shifts: own.length,
        weekHours: hoursLabel(sum(shifts.filter((s) => s.date >= mon && s.date <= ymd(now)), shiftHours)),
        next: up.length ? { day: fmtDate(isoDate(up[0].day), { weekday: "long", day: "numeric", month: "long" }), amount: money(sum(same, (p) => p.amount)), net: same.every((p) => p.net), jobs: [...new Set(same.map((p) => p.job))] } : null,
      };
    },
  };
  boot();
})();
