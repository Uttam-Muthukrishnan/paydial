/* Paydial — shift, pay and payday tracker synced through Supabase. (Grew out of Punchcard; internal names such as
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
  if (window.top !== window.self) {
    document.body.textContent = "Open Paydial directly at its own address.";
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
  const SITE_URL = IS_APP ? "https://uttam-muthukrishnan.github.io/paydial/" : location.origin + location.pathname;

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
  let lastPunched = null;
  let tickTimer = null;

  /* ---------------- local storage ---------------- */
  // Paydial (…/paydial/), its preview (…/paydial-preview/) and Punchcard (…/punchcard/) share one
  // website address, so each keeps its own saved data under its own names and never touches the others'.
  const NS = IS_APP ? "paydial" : /\/paydial-preview\//.test(location.pathname) ? "paydial-preview" : /\/punchcard-preview\//.test(location.pathname) ? "punchcard-preview" : /\/paydial\//.test(location.pathname) ? "paydial" : "punchcard";
  const PREVIEW = /-preview$/.test(NS);
  const sk = (k) => (NS === "punchcard" ? k : k.replace(/^punchcard\./, NS + "."));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(sk(k))); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(sk(k), JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(sk(k)); } catch {} },
  };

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
    document.title = "Paydial (preview)";
    const b = document.createElement("div");
    b.className = "preview-banner";
    b.setAttribute("role", "note");
    b.textContent = "Preview: changes being tested. The live app is not affected.";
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

  function money(n) {
    try {
      return new Intl.NumberFormat(LOCALE, { style: "currency", currency: settings.currency, maximumFractionDigits: 2 }).format(n);
    } catch { return n.toFixed(2); }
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
  // Twelve colours that stay apart from each other on the black background.
  // Mid-tones that stand out (3:1 or more) on both the light and the dark background.
  // Bright enough to read on the ember dial, deep enough to see on white.
  const JOB_COLORS = ["#F08C00", "#339AF0", "#12B886", "#E64980", "#845EF7", "#74B816", "#FAB005", "#15AABF", "#BE4BDB", "#FF922B", "#4C6EF5", "#868E96"];
  const jobColor = (j) => JOB_COLORS[((j && j.color) || 0) % JOB_COLORS.length];
  const jobById = (id) => (id && jobs.find((j) => j.id === id)) || null;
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
    const s = { ...(base || { name: "", rate: 0, currency: "USD", active_start: null }) };
    if ("name" in row) s.name = row.name || "";
    if ("rate" in row) s.rate = Number(row.rate) || 0;
    if ("currency" in row) s.currency = row.currency || "USD";
    if ("active_start" in row) s.active_start = row.active_start || null;
    if ("active_job_id" in row) s.active_job_id = row.active_job_id || null;
    return s;
  }

  /* ---------------- toast + sync pill ---------------- */
  let toastT;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 2800);
  }

  function setSync(state) {
    const pill = $("#syncPill");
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

  function queue(...ops) {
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
    if (/fetch|network|timeout|load failed/i.test(msg)) return true;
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

  async function flush() {
    if (flushing || !sb || !user || !authed) return;
    if (!outbox.length) { if (appOpen) setSync(navigator.onLine ? "ok" : "offline"); return; }
    flushing = true;
    // The database refuses changes until two-step sign-in is passed; keep them queued, don't lose them.
    if (await mfaPending()) { flushing = false; return; }
    if (appOpen) setSync("saving");
    let rejected = false;
    while (outbox.length) {
      const err = await send(outbox[0]);
      if (err && isRetryable(err)) { flushing = false; if (appOpen) setSync("offline"); return; }
      if (err) {
        rejected = true;
        failed.push(outbox[0]); failReason = err.message || "the server refused it";
        saveFailed();
      }
      outbox.shift();
      saveOutbox();
    }
    if (rejected) renderFailBar();
    flushing = false;
    if (appOpen) setSync("ok");
    if (rejected) refresh(); // put the screen back in line with what's really saved
  }

  /* ---------------- load from server ---------------- */
  async function fetchAllShifts() {
    const all = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from("shifts").select("*").order("date").range(from, from + PAGE - 1);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < PAGE) return all;
    }
  }

  async function refresh() {
    if (!sb || !user || !authed) return false;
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
          name: had.name || "", rate: Number(had.rate) || 0, currency: had.currency || "USD",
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
      showMfa(async () => { await startSession(u); }, "Enter the 6-digit code from your authenticator app to keep using Paydial.");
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

  // Paydial is made for work in Germany, so euros come first; other currencies stay available.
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
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    $("#app").hidden = true;
    $("#lock").hidden = false;
    SCREENS.forEach((x) => { $("#" + x).hidden = x !== id; });
    const el = $("#" + id);
    const leadEl = $(".lead", el);
    if (leadEl) {
      if (!leadEl.dataset.default) leadEl.dataset.default = leadEl.textContent;
      leadEl.textContent = lead || leadEl.dataset.default;
    }
    const err = $(".error", el); if (err) err.textContent = "";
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
    if (first && !isIOS) setTimeout(() => first.focus(), 30); // iOS: don't pop the keyboard uninvited
  }
  document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => {
    const from = b.closest("form"), to = $("#" + b.dataset.show);
    if (from && from.email && to.email && from.email.value) to.email.value = from.email.value;
    showScreen(b.dataset.show);
  }));

  async function withBusy(form, label, fn) {
    const btn = $("button[type=submit]", form), was = btn.textContent;
    btn.disabled = true; btn.textContent = label;
    try { await fn(); }
    catch (e) { $(".error", form).textContent = e.friendly ? e.message : friendlyAuthError(e); }
    finally { btn.disabled = false; btn.textContent = was; }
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
    if (/^(password|qwerty|letmein|welcome|punchcard|paydial)\d*$/i.test(pw)) return "That password is too easy to guess. Pick another.";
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
  const formError = (form, e) => { $(".error", form).textContent = e.friendly ? e.message : "Something went wrong. Try again."; };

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

  async function startSession(u, { offline = false } = {}) {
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
    if (user) { store.del(cacheKey()); store.del(outboxKey()); store.del(failedKey()); store.del(taxKey()); }
    store.del("punchcard.lastUser");
    cancelReminders();
    if (channel) { try { sb.removeChannel(channel); } catch {} channel = null; }
    user = null; settings = null; shifts = []; jobs = []; outbox = []; failed = []; authed = false; mfaOn = false;
    $("#failBar").hidden = true;
    unlockScreen();
  }

  // scope "global" ends the sessions on every device, not just this one.
  async function signOut(scope = "local") {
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
    const app = $("#app");
    app.hidden = false;
    $("#installTip").hidden = IS_APP || !(isIOS && !isStandalone && !store.get("punchcard.installTipSeen"));
    if (!calm()) {
      // Boot sequence: panels wipe in, the dial draws itself, the numbers count up from zero.
      app.classList.remove("boot"); void app.offsetWidth; app.classList.add("boot");
      clearTimeout(bootT);
      bootT = setTimeout(() => app.classList.remove("boot"), 2800);
      dialMonth = ""; dialSig = ""; listSig = "";
      ["#sumPay", "#sumHours", "#sumShifts", "#sumDays", "#sumOff", "#dcValue"].forEach((s) => { const el = $(s); el._v = 0; el._key = null; });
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
    tickTimer = setInterval(renderClock, 1000);
    offerReminders();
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
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.innerHTML = `
      ${showDate ? `<div class="shift-date"><b>${dt.getDate()}</b><small>${esc(dt.toLocaleDateString(LOCALE, { weekday: "short" }))}</small></div>` : ""}
      <div class="shift-mid">
        <div class="shift-job" hidden><i></i><span></span></div>
        <div class="shift-time">${esc(s.start)} to ${esc(s.end)}${s.breakMin ? ` <small>(${Number(s.breakMin) || 0} min break)</small>` : ""}</div>
        <div class="shift-note"></div>
      </div>
      <div class="shift-pay"><b>${esc(money(shiftPay(s)))}</b><small>${hoursLabel(shiftHours(s))} h</small></div>`;
    $(".shift-note", li).textContent = s.note || "";
    const job = jobById(s.jobId);
    if (job) {
      const tag = $(".shift-job", li);
      tag.hidden = false;
      $("span", tag).textContent = job.name + (job.archived ? " (removed)" : "");
      tag.style.setProperty("--c", jobColor(job));
    }
    const open = () => { $("#dayDialog").close(); openShift(s); };
    li.addEventListener("click", open);
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    return li;
  }

  /* ---------------- motion helpers ---------------- */
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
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
    el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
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
      g.appendChild(svgEl("line", { x1, y1, x2, y2, class: "tick" + (major ? " major" : ""), "--i": i }));
    }
    // A slow radar sweep: a fading trail of thin slices behind a leading line.
    const sweep = svgEl("g", { class: "d-sweep", "aria-hidden": "true" });
    const SLICES = 12, W = 3.5;
    for (let k = 0; k < SLICES; k++) {
      sweep.appendChild(svgEl("path", { d: wedge(84, 176, -(k + 1) * W, -k * W), opacity: (0.16 * (1 - k / SLICES)).toFixed(3) }));
    }
    const [x1, y1] = polar(84, 0).split(" "), [x2, y2] = polar(194, 0).split(" ");
    sweep.appendChild(svgEl("line", { x1, y1, x2, y2 }));
    $("#dialSvg").insertBefore(sweep, $("#dialNeedle"));
  })();

  let dialInfo = null;   // { days: [{ date, label, hrs, pay, count }], totalHrs, totalPay }
  let hoverDate = null;  // the day being pointed at, shown in the centre of the dial
  let dialMonth = "";
  let enterT = 0;
  let dialSig = "";  // what the segments were last drawn from; unchanged data means no redraw (and no re-animation)
  let listSig = "";

  // Returns true when the month changed (the caller staggers the shift list in too).
  function renderDial(byDay, days, todayStr, totalHrs, totalPay) {
    const y = view.getFullYear(), m = view.getMonth();
    const g = $("#dialDays"), dial = $("#dial");
    const monthKey = `${y}-${m}`;
    const span = 360 / days, gap = Math.min(1.1, span * 0.08);

    const info = { days: [], totalHrs, totalPay };
    for (let d = 1; d <= days; d++) {
      const date = `${y}-${pad(m + 1)}-${pad(d)}`;
      const list = byDay[date] || [];
      const hrs = list.reduce((a, s) => a + shiftHours(s), 0);
      const pay = list.reduce((a, s) => a + shiftPay(s), 0);
      const label = new Date(y, m, d).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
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
      dial.classList.remove("enter"); void dial.offsetWidth; dial.classList.add("enter");
      clearTimeout(enterT);
      enterT = setTimeout(() => dial.classList.remove("enter"), $("#app").classList.contains("boot") ? 2600 : 1600);
    }
    if (sig !== dialSig) {
      dialSig = sig;
      drawSegments(g, info, span, gap, todayStr);
    }
    lastPunched = null;

    // Ticks and needle show how far through the month you are.
    const now = new Date(), current = y === now.getFullYear() && m === now.getMonth();
    const frac = current ? (now.getDate() - 0.5) / days : view < startOfMonth(now) ? 1 : 0;
    document.querySelectorAll("#dialTicks .tick").forEach((t, i) => t.classList.toggle("on", i / TICKS < frac));
    dial.classList.toggle("away", !current);
    if (current) $("#dialNeedle").style.transform = `rotate(${(now.getDate() - 0.5) * span}deg)`;
    renderCenter();
    return fresh;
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
      seg.appendChild(svgEl("path", { class: "base", d: wedge(R_IN, R_OUT, a0, a1) }));
      if (count) {
        // One band per job, stacked outwards; the whole fill still grows with the day's total hours.
        const total = Math.max(0.16, Math.min(1, hrs / FULL_DAY_H)) * (R_OUT - R_IN);
        let r0 = R_IN;
        parts.forEach((p, k) => {
          const r1 = k === parts.length - 1 ? R_IN + total : r0 + total * (hrs ? p.hrs / hrs : 1 / parts.length);
          const band = svgEl("path", { class: "fill", d: wedge(r0, r1, a0, a1) });
          band.style.fill = p.color;
          seg.appendChild(band);
          r0 = r1;
        });
      }
      if (count > 1) {
        const [cx, cy] = polar(180, mid).split(" ");
        seg.appendChild(svgEl("circle", { class: "dot", cx, cy, r: 2.4 }));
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
  function renderCenter() {
    if (!dialInfo || !settings) return;
    const label = $("#dcLabel"), value = $("#dcValue"), sub = $("#dcSub");
    const day = hoverDate && dialInfo.days.find((x) => x.date === hoverDate);
    if (day) {
      const dt = parseYmd(day.date);
      scramble(label, dt.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" }), null, 280);
      setText(value, day.count ? `${hoursLabel(day.hrs)}h` : "Off");
      sub.textContent = day.count ? (day.parts.length > 1 ? `${money(day.pay)}, ${day.parts.length} jobs` : money(day.pay)) : "tap to log";
    } else if (settings.active_start) {
      const start = new Date(settings.active_start), job = jobById(settings.active_job_id);
      scramble(label, job && activeJobs().length > 1 ? `At ${job.name}` : "On shift", null, 400);
      setText(value, timerText(Math.max(0, Math.floor((Date.now() - start) / 1000))));
      sub.textContent = `since ${start.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" })}`;
    } else {
      scramble(label, view.toLocaleString(LOCALE, { month: "long" }), null, 400);
      countTo(value, dialInfo.totalHrs, hoursLabel);
      sub.textContent = "hours worked";
    }
    $("#dial").classList.toggle("on", !day && !!settings.active_start);
  }

  function renderMonth() {
    const y = view.getFullYear(), m = view.getMonth();
    const monthName = view.toLocaleString(LOCALE, { month: "long" });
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
    renderByJob(list);
    queueMicrotask(renderPaydays);

    // Only rebuild the list when its contents changed, so a background sync doesn't make it flicker.
    const sig = settings.currency + JSON.stringify(list.map((s) => [s.id, s.jobId, s.date, s.start, s.end, s.breakMin, s.rate, s.note]))
      + jobs.map((j) => j.id + j.name + j.color + j.archived).join();
    const ol = $("#shiftList");
    if (sig !== listSig || fresh) {
      listSig = sig;
      ol.innerHTML = "";
      $("#emptyLog").hidden = list.length > 0;
      list.slice().reverse().forEach((s, i) => { const li = shiftItem(s); li.style.setProperty("--i", i); ol.appendChild(li); });
      if (fresh && !calm()) {
        ol.classList.remove("stagger"); void ol.offsetWidth; ol.classList.add("stagger");
        clearTimeout(ol._t);
        ol._t = setTimeout(() => ol.classList.remove("stagger"), 60 * list.length + 2200);
      }
    }

    if ($("#dayDialog").open) fillDay($("#dayDialog").dataset.date);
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
      b.style.setProperty("--c", r.job ? jobColor(r.job) : "#868E96");
      b.style.setProperty("--p", String(Math.round(share * 100)));
      b.style.setProperty("--i", String(i));
      b.style.setProperty("--s", `${Math.round(92 + 70 * Math.sqrt(share))}px`);
      const name = document.createElement("span"); name.className = "b-name"; name.setAttribute("translate", "no");
      name.textContent = r.job ? r.job.name : "No job";
      const pct = document.createElement("span"); pct.className = "b-pct";
      pct.textContent = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 1 }).format(share);
      const pay = document.createElement("span"); pay.className = "b-pay"; pay.textContent = money(r.pay);
      b.append(name, pct, pay);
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
      b.innerHTML = "<i></i><span></span>";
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

  let clockPickSig = "";
  function renderClock() {
    if (!settings) return;
    const box = $("#clock"), btn = $("#clockBtn"), timer = $("#clockTimer"), status = $("#clockStatus");
    const pickBox = $("#clockJobs");
    if (settings.active_start) {
      const start = new Date(settings.active_start);
      const secs = Math.max(0, Math.floor((Date.now() - start) / 1000));
      const sameDay = ymd(start) === ymd(new Date());
      const t = start.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
      const job = jobById(settings.active_job_id), at = job ? ` at ${job.name}` : "";
      box.classList.add("on");
      box.style.setProperty("--c", job ? jobColor(job) : "var(--accent)");
      scramble(status, sameDay ? `On shift${at} since ${t}` : `On shift${at} since ${start.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" })}, ${t}`);
      timer.hidden = false;
      timer.textContent = timerText(secs);
      btn.textContent = "Clock out";
      pickBox.hidden = true; clockPickSig = "";
    } else {
      box.classList.remove("on");
      const multi = activeJobs().length > 1;
      scramble(status, multi ? `You're off the clock${settings.name ? `, ${settings.name}` : ""}. Clock in to:` : `You're off the clock${settings.name ? `, ${settings.name}` : ""}.`);
      timer.hidden = true;
      btn.textContent = "Clock in";
      // Only rebuild the chips when the jobs change (this runs every second).
      const sig = activeJobs().map((j) => `${j.id}:${j.name}:${j.color}`).join("|");
      if (sig !== clockPickSig) {
        clockPickSig = sig;
        renderJobPick(pickBox, pickBox.dataset.value || defaultJobId(), (j) => store.set(lastJobKey(), j.id));
      }
    }
    renderCenter();
  }

  const setActive = (iso, jobId = null) => queue({ table: "settings", op: "upsert", row: settingsPatch({ active_start: iso, active_job_id: iso ? jobId : null }) });

  $("#clockBtn").addEventListener("click", () => {
    if (!settings.active_start) {
      const jobId = $("#clockJobs").dataset.value || defaultJobId();
      const job = jobById(jobId);
      if (jobId) store.set(lastJobKey(), jobId);
      setActive(new Date().toISOString(), jobId);
      const box = $("#clock");
      box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash");
      setTimeout(() => box.classList.remove("flash"), 950);
      toast(`Clocked in${job && activeJobs().length > 1 ? ` at ${job.name}` : ""}. The timer shows on all your devices.`);
    } else {
      const start = new Date(settings.active_start), end = new Date();
      openShift(null, { date: ymd(start), start: hm(start), end: hm(end), jobId: settings.active_job_id }, true);
    }
  });

  /* ---------------- day dialog ---------------- */
  const dayDialog = $("#dayDialog");
  function fillDay(date) {
    const list = shifts.filter((s) => s.date === date).sort(byDate);
    if (!list.length) { dayDialog.close(); return; }
    $("#dayTitle").textContent = parseYmd(date).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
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

  function updatePreview() {
    const s = readShiftForm();
    const warn = $("#shiftWarn");
    $("#shiftError").textContent = "";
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
      // Two jobs on one day: warn if this shift overlaps another one you've logged that day.
      const span = (x) => { const a = toMin(x.start); let b = toMin(x.end); if (b <= a) b += 1440; return [a, b]; };
      const [a0, a1] = span(s);
      const clash = shifts.find((o) => o.date === s.date && !(editing && editing.id === o.id) && (() => { const [b0, b1] = span(o); return a0 < b1 && b0 < a1; })());
      if (clash) {
        const cj = jobById(clash.jobId);
        msg = `This overlaps your ${cj ? `${cj.name} ` : ""}shift from ${clash.start} to ${clash.end} that day. Check the times.`;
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
    lastPunched = s.date;
    view = startOfMonth(parseYmd(s.date));
    const job = jobById(s.jobId), at = job && jobs.length > 1 ? ` at ${job.name}` : "";
    const msg = clockingOut ? `Clocked out. Shift${at} saved.` : editing ? `Shift${at} updated.` : `Shift${at} saved.`;
    shiftDialog.close();
    queue(...ops);
    toast(`${msg} ${hoursLabel(shiftHours(s))} h, ${money(shiftPay(s))}.`);
  });

  $("#deleteShiftBtn").addEventListener("click", () => {
    if (editing && editing.clockOut) {
      if (!confirm("Discard this clock-in? No shift will be saved.")) return;
      shiftDialog.close();
      setActive(null);
      toast("Clock-in discarded.");
      return;
    }
    if (!confirm("Delete this shift? This can't be undone.")) return;
    shiftDialog.close();
    queue({ table: "shifts", op: "delete", id: editing.id });
    toast("Shift deleted.");
  });

  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  // Tap the dimmed area around a dialog to close it.
  document.querySelectorAll("dialog").forEach((d) => d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  }));

  /* ---------------- navigation ---------------- */
  const goMonth = (delta) => { view = new Date(view.getFullYear(), view.getMonth() + delta, 1); renderMonth(); };
  $("#prevMonth").addEventListener("click", () => goMonth(-1));
  $("#nextMonth").addEventListener("click", () => goMonth(1));
  $("#todayBtn").addEventListener("click", () => { view = startOfMonth(new Date()); renderMonth(); });
  $("#addShiftBtn").addEventListener("click", () => {
    const today = new Date();
    const inView = today.getMonth() === view.getMonth() && today.getFullYear() === view.getFullYear();
    openShift(null, { date: inView ? ymd(today) : ymd(view) });
  });
  document.addEventListener("keydown", (e) => {
    if (!appOpen || document.querySelector("dialog[open]") || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === "ArrowLeft") goMonth(-1);
    if (e.key === "ArrowRight") goMonth(1);
  });

  // Swipe left/right on the dial to change month.
  (() => {
    let x0 = null, y0 = null;
    const card = $("#dial");
    card.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    card.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goMonth(dx < 0 ? 1 : -1);
    }, { passive: true });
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
  const suggestClass = (p) => GermanPayroll.findTaxClass({
    married: !!p.married, partnerWorks: !!p.partnerWorks, yourShare: Number(p.share) || 0.5, singleParent: !!p.singleParent,
  });
  const JOB_DEFAULTS = { category: "parttime", periodEnd: 0, payDay: 0 };
  const taxDialog = $("#taxDialog");
  const tf = $("#taxForm");
  const ROMAN = ["I", "II", "III", "IV", "V", "VI"];
  const euro = (n) => new Intl.NumberFormat(LOCALE, { style: "currency", currency: "EUR" }).format(n);
  const pct = (n) => new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 1 }).format(n);
  const ord = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
  const isoDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const shortDate = (s) => isoDate(s).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
  const payDate = (s) => isoDate(s).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });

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
    const list = activeJobs();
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
    const jobsShown = [...list];
    const active = settings.active_start ? { start: new Date(settings.active_start), jobId: settings.active_job_id || (sole && sole.id) } : null;
    // Archived jobs still get paid for shifts that haven't been paid yet.
    jobs.filter((j) => j.archived).forEach((j) => jobsShown.push(j));
    jobsShown.forEach((job) => {
      const setup = jobSetup(p, job.id);
      const periods = GermanPayroll.openPayPeriods(today, setup);
      periods.forEach((per) => {
        const own = (s) => s.jobId === job.id || (!s.jobId && sole && sole.id === job.id);
        const inPer = shifts.filter((s) => own(s) && s.date >= per.start && s.date <= per.end);
        let gross = inPer.reduce((a, s) => a + shiftPay(s), 0), hours = inPer.reduce((a, s) => a + shiftHours(s), 0), live = false;
        if (active && active.jobId === job.id) {
          const d = ymd(active.start);
          if (d >= per.start && d <= per.end) {
            const h = Math.max(0, (now - active.start) / 3600000);
            gross += h * (Number(job.rate) || 0); hours += h; live = true;
          }
        }
        gross = Math.round(gross * 100) / 100;
        if (job.archived && !gross) return;
        if (!per.current && !gross) return;
        items.push({ job, setup, per, gross, hours, live, shifts: inPer.length, main: p.mainJob === job.id });
      });
    });
    return items.sort((a, b) => a.per.payday.localeCompare(b.per.payday) || a.job.sort - b.job.sort);
  }

  function netFor(item, p, rates) {
    if (!rates || !p.german) return null;
    try {
      return GermanPayroll.calculate(taxInput(p, item.setup.category, item.gross, !item.main), rates);
    } catch { return null; }
  }

  // A period ending next year uses the newest published rates until that year's are out.
  function earlyRatesNote(rows) {
    const early = [...new Set(rows.filter((r) => r.result && r.result.year < r.per.taxYear).map((r) => r.per.taxYear))];
    return early.length ? ` Pay for ${early.join(", ")} uses the ${rows.find((r) => r.result).result.year} rates until the new ones are published.` : "";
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
    const p = taxProfile();
    const items = payItems();
    const years = [...new Set(items.map((i) => i.per.taxYear))];
    if (p.german && window.GermanPayroll) {
      await Promise.all(years.map((y) => ratesFor(y).catch(() => null)));
      if (run !== payRun || !settings) return; // a newer refresh started, or you signed out meanwhile
    }
    const rows = items.map((it) => {
      const rates = ratesByYear[it.per.taxYear];
      return Object.assign(it, { result: netFor(it, p, rates) });
    });
    const sig = JSON.stringify([ymd(new Date()), !!store.get(taxKey()), p.german, rows.map((r) => [r.job.id, r.job.name, r.job.color, r.per.payday, r.gross, r.live, r.result && r.result.monthly.net, r.result && r.result.monthly.taxes, r.main, r.setup.category])]);
    if (sig === paydaySig) return;
    paydaySig = sig;
    const todayD = isoDate(ymd(new Date()));
    listEl.textContent = "";
    rows.forEach((r) => {
      const li = document.createElement("li");
      li.className = "payday" + (r.live ? " live" : "") + (r.per.current ? "" : " due");
      li.style.setProperty("--c", jobColor(r.job));
      const days = Math.round((isoDate(r.per.payday) - todayD) / 86400000);
      const when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days < 0 ? "Paid" : `In ${days} days`;
      li.innerHTML =
        '<div class="pd-when"><b></b><span></span></div>' +
        '<div class="pd-what"><span class="pd-job"><i aria-hidden="true"></i><span></span></span><span class="pd-period"></span></div>' +
        '<div class="pd-money"><b></b><span></span></div>';
      const [whenB, whenS] = li.querySelectorAll(".pd-when > *");
      whenB.textContent = payDate(r.per.payday); whenS.textContent = when;
      const jobName = $(".pd-job > span", li);
      jobName.textContent = r.job.name; jobName.setAttribute("translate", "no");
      if (r.job.archived) $(".pd-job", li).append(document.createTextNode(" (removed)"));
      const span = `${shortDate(r.per.start)} – ${shortDate(r.per.end)}`;
      $(".pd-period", li).textContent = r.per.current
        ? `${span}, so far${r.live ? ", incl. this shift" : ""}`
        : `${span}, finished`;
      const [moneyB, moneyS] = li.querySelectorAll(".pd-money > *");
      if (r.result) {
        moneyB.textContent = money(r.result.monthly.net);
        moneyS.textContent = `of ${money(r.gross)} gross`;
        // Visible, not only on hover: which rules apply and what's taken off.
        const rules = r.result.appliedRules === "minijob" ? "Minijob rules"
          : r.main ? `Main job, class ${ROMAN[r.result.input.taxClass - 1]}` : "Second job, class VI";
        const d = document.createElement("span");
        d.className = "pd-period";
        d.textContent = `${rules}: tax ${money(r.result.monthly.taxes)}, insurance ${money(r.result.monthly.insurance)}`;
        $(".pd-what", li).append(d);
      } else {
        moneyB.textContent = money(r.gross);
        moneyS.textContent = p.german ? "gross (rates not loaded)" : "gross";
      }
      listEl.append(li);
    });
    $("#paydayEmpty").hidden = rows.length > 0;
    const note = $("#paydayNote");
    const anyLive = rows.some((r) => r.live);
    note.textContent = !p.german ? "Gross pay. Turn on German tax and insurance in Tax & pay setup to see take-home pay."
      : (anyLive ? "Updating live while you're on shift. " : "") +
        "Take-home estimates after tax and insurance." +
        (settings.currency && settings.currency !== "EUR" ? ` Your ${settings.currency} amounts are treated as euros.` : "") +
        minijobWarning(rows) + earlyRatesNote(rows);
    renderNextPay(rows, p);
  }

  // The headline: the next date money reaches your bank account, and how much.
  function renderNextPay(rows, p) {
    const box = $("#nextPay");
    if (!box) return;
    const setupDone = !!store.get(taxKey());
    const upcoming = rows.filter((r) => r.gross > 0).sort((a, b) => a.per.payday.localeCompare(b.per.payday));
    nextPays = upcoming.map((r) => ({ day: r.per.payday, job: r.job.name, amount: r.result ? r.result.monthly.net : r.gross, net: !!r.result }));
    syncReminders();
    $("#npSetup").hidden = setupDone && p.german;
    box.hidden = false;
    if (!upcoming.length) {
      setText($("#npAmount"), "");
      $("#npWhen").textContent = "Log your first shift and Paydial shows here what reaches your bank account, and when.";
      return;
    }
    const day = upcoming[0].per.payday;
    const same = upcoming.filter((r) => r.per.payday === day);
    const net = same.every((r) => r.result);
    const total = same.reduce((a, r) => a + (r.result ? r.result.monthly.net : r.gross), 0);
    const days = Math.round((isoDate(day) - isoDate(ymd(new Date()))) / 86400000);
    const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
    countTo($("#npAmount"), total, money, 1100);
    $("#npWhen").textContent = "";
    const strong = document.createElement("strong");
    strong.textContent = payDate(day);
    $("#npWhen").append(
      document.createTextNode(net ? "To your bank account on " : "Gross pay on "), strong,
      document.createTextNode(` (${when}), from ${same.map((r) => r.job.name).join(" and ")}${same.some((r) => r.per.current) ? ", so far" : ""}.`));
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
    const list = activeJobs();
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
        '<div class="row2"><label>Pay period <select data-k="periodEnd"></select></label>' +
        '<label>Paid on <select data-k="payDay"></select></label></div>' +
        '<label class="check main-pick"><input type="radio" name="mainJob"> My main job</label>' +
        '<p class="small-print tax-job-next"></p>';
      $("legend span", fs).textContent = job.name;
      $("legend span", fs).setAttribute("translate", "no");
      $('[data-k="category"]', fs).value = s.category === "employee" ? "parttime" : s.category;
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
  const KIND_HINTS = {
    parttime: "Most jobs. Up to 603 € a month it's treated as a minijob automatically; from 603 to 2,000 € you pay reduced insurance (midijob).",
    minijob: "Your contract says minijob (up to 603 € a month). No wage tax for you; you pay a small pension contribution unless you opted out.",
    student: "You're enrolled at a university and work up to 20 hours a week in term time. You only pay pension insurance through the job.",
    apprentice: "Vocational training (Ausbildung). Up to 325 € a month your employer pays all the insurance.",
  };
  function describeJobs() {
    const today = ymd(new Date());
    tf.querySelectorAll(".tax-job").forEach((fs) => {
      $(".kind-hint", fs).textContent = KIND_HINTS[$('[data-k="category"]', fs).value] || "";
      const s = { periodEnd: $('[data-k="periodEnd"]', fs).value, payDay: $('[data-k="payDay"]', fs).value };
      const per = GermanPayroll.payPeriod(today, s);
      const due = GermanPayroll.payPeriod(today, Object.assign({}, s, { weekendEarlier: false })).payday;
      const moved = due !== per.payday ? ` (the ${ord(isoDate(due).getDate())} is a weekend or public holiday, so it comes the working day before)` : "";
      $(".tax-job-next", fs).textContent = `Now: ${shortDate(per.start)} – ${shortDate(per.end)}, paid ${payDate(per.payday)}${moved}.`;
    });
  }

  function readTaxForm() {
    const p = taxProfile();
    const jobsMap = Object.assign({}, p.jobs);
    let main = p.mainJob;
    tf.querySelectorAll(".tax-job").forEach((fs) => {
      jobsMap[fs.dataset.id] = {
        category: $('[data-k="category"]', fs).value,
        periodEnd: Number($('[data-k="periodEnd"]', fs).value),
        payDay: Number($('[data-k="payDay"]', fs).value),
      };
      if ($('input[name="mainJob"]', fs).checked) main = fs.dataset.id;
    });
    const yes = (name) => tf.elements[name].value === "yes";
    Object.assign(p, {
      german: tf.german.checked, state: tf.state.value || p.state, under25: tf.under25.value,
      married: yes("married"), partnerWorks: yes("partnerWorks"), share: tf.elements.share.value || "0.5",
      singleParent: yes("singleParent"), classManual: tf.taxClass.value,
      age: tf.age.value, children: tf.children.value, extraRate: tf.extraRate.value, church: yes("church"),
      mainJob: main, jobs: jobsMap,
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
    $("#taxNet").textContent = euro(net ? m.gross : m.net);
    $("#taxRatio").textContent = net
      ? `Gives ${euro(m.net)} net. You keep ${pct(r.netRatio)} of your gross.`
      : `You keep ${pct(r.netRatio)} of your gross. ${euro(m.net * 12)} a year.`;
    const bar = $("#taxBar");
    const share = (v) => (m.gross ? Math.max(0, v / m.gross) : 0);
    bar.style.setProperty("--net", share(m.net));
    bar.style.setProperty("--tax", share(m.taxes));
    bar.style.setProperty("--ins", share(m.insurance));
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
      (rates.exactYear === false ? ` The ${new Date().getFullYear()} rates aren't published yet, so these are the latest available.` : "");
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
  taxDialog.addEventListener("close", () => { paydaySig = ""; renderPaydays(); });
  $("#npSetup").addEventListener("click", () => $("#taxBtn").click());
  // Keep the panel current while on shift, and roll over at midnight.
  setInterval(() => {
    if (!settings || document.hidden) return;
    const stale = Date.now() - lastPayRender > (settings.active_start ? 10000 : 300000);
    if (stale) renderPaydays();
  }, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderPaydays(); });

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
    store.set(hideKey, on); applyHide(on);
    toast(on ? "Amounts hidden on this device." : "Amounts shown.");
  });

  /* ---------------- dock (phone navigation) ---------------- */
  const dockLinks = [...document.querySelectorAll(".dock [data-dock]")];
  dockLinks.forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault(); // no #hash in the address: the sign-in links use it
    const target = document.getElementById(a.dataset.dock);
    target.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
    dockLinks.forEach((x) => x.setAttribute("aria-current", String(x === a)));
  }));
  document.querySelector("[data-dock-settings]").addEventListener("click", () => $("#settingsBtn").click());
  if ("IntersectionObserver" in window) {
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => seen.set(en.target.id, en.intersectionRatio));
      let best = null, ratio = 0;
      seen.forEach((r, id) => { if (r > ratio) { ratio = r; best = id; } });
      if (best) dockLinks.forEach((x) => x.setAttribute("aria-current", String(x.dataset.dock === best)));
    }, { threshold: [0, .25, .5, .75, 1] });
    dockLinks.forEach((a) => io.observe(document.getElementById(a.dataset.dock)));
  }

  /* ---------------- reminders (Android and iPhone app) ---------------- */
  // A website can't wake your phone at a set time, so reminders are a feature of the installed app.
  // They're scheduled on the phone itself: nothing is sent to a server, and they work offline.
  //  - Payday: 9:00 on each upcoming payday, with the expected amount.
  //  - Still clocked in: after REMIND_CLOCK_H hours on the clock, in case you forgot to clock out.
  const REMIND_CLOCK_H = 10;
  const notes = plugin("LocalNotifications");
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
    const clock = on && settings.active_start ? { start: settings.active_start, job: (jobById(settings.active_job_id) || {}).name || "" } : null;
    const sig = JSON.stringify([on, LANG, settings.currency, pays, clock]);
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
      if (clock) {
        const at = new Date(new Date(clock.start).getTime() + REMIND_CLOCK_H * 3600000);
        if (at.getTime() > now) {
          const where = clock.job ? (LANG === "de" ? ` bei ${clock.job}` : ` at ${clock.job}`) : "";
          list.push({
            id: 1,
            title: LANG === "de" ? "Noch eingestempelt?" : "Still clocked in?",
            body: LANG === "de"
              ? `Sie sind seit ${REMIND_CLOCK_H} Stunden${where} eingestempelt. Öffnen Sie Paydial, um auszustempeln oder die Zeiten zu korrigieren.`
              : `You've been clocked in${where} for ${REMIND_CLOCK_H} hours. Open Paydial to clock out or fix the times.`,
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
    if (want && !ok) toast("Notifications are off for Paydial. Turn them on in your phone's settings, then try again.");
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
      $("#lockRow").hidden = !ok;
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
          showMfa(() => startSession(u), "That authenticator code wasn't right. Enter the code showing now to keep using Paydial.");
          fail("That authenticator code wasn't right.");
        }
      }
    }
    sf.curCode.value = "";
  }
  async function busyButton(btn, label, fn) {
    const msg = $("#settingsMsg"), was = btn.textContent;
    btn.disabled = true; btn.textContent = label; msg.textContent = "";
    try { await fn(); }
    catch (e) { msg.textContent = e.message || "Something went wrong. Try again."; }
    finally { btn.disabled = false; btn.textContent = was; }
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
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Paydial ${new Date().toISOString().slice(0, 16)}`, issuer: "Paydial" });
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
      await bio.verifyIdentity({ reason: T("Unlock Paydial"), title: T("Unlock Paydial"), negativeButtonText: T("Cancel"), useFallback: true });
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
    try { await proveItsYou(); unlockScreen(); if (appOpen) { flush(); refresh(); renderClock(); } }
    catch { $("#unlockMsg").textContent = "Couldn't confirm it's you. Try again, or sign out and sign in with your password."; }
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
      toast("App lock is on. You'll unlock Paydial when you come back to it.");
      return;
    }
    let cred;
    try {
      cred = await navigator.credentials.create({ publicKey: {
        rp: { name: "Paydial" },
        user: { id: rand(16), name: user.email, displayName: "Paydial app lock" },
        challenge: rand(32), timeout: 60000, attestation: "none",
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      } });
    } catch { fail("App lock wasn't turned on. Try again and confirm with Face ID, Touch ID or your passcode."); }
    store.set(lockKey(), { id: b64(cred.rawId) });
    renderSecurity();
    toast("App lock is on. You'll unlock Paydial when you come back to it.");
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

  $("#deleteAccountBtn").addEventListener("click", (e) => busyButton(e.currentTarget, "Deleting…", async () => {
    await checkCurrentPassword();
    if (!confirm(`Delete your account and all ${shifts.length} shift(s) for good? This can't be undone. Export a CSV first if you want a copy.`)) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) fail(`Couldn't delete the account: ${error.message}`);
    settingsDialog.close();
    store.del(lockKey());
    clearLocal();
    try { await sb.auth.signOut(); } catch {}
    showScreen("signInForm", "Your account and all its shifts have been deleted.");
  }));

  async function deliver(name, text, type) {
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
    const rows = [["Date", "Job", "Start", "End", "Break (min)", "Hours", "Rate", "Pay", "Note"]];
    const list = monthShifts();
    list.forEach((s) => rows.push([s.date, (jobById(s.jobId) || {}).name || "", s.start, s.end, s.breakMin, rawHours(shiftHours(s)), s.rate, shiftPay(s).toFixed(2), s.note || ""]));
    rows.push(["Total", "", "", "", "", rawHours(list.reduce((a, s) => a + shiftHours(s), 0)), "", list.reduce((a, s) => a + shiftPay(s), 0).toFixed(2), ""]);
    deliver(`shifts-${view.getFullYear()}-${pad(view.getMonth() + 1)}.csv`, "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), "text/csv");
  });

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
      const dark = window.matchMedia("(prefers-color-scheme: dark)");
      const paint = () => {
        bar.setStyle({ style: dark.matches ? "DARK" : "LIGHT" }).catch(() => {});
        bar.setBackgroundColor({ color: dark.matches ? "#0A161D" : "#EDF1F3" }).catch(() => {});
      };
      paint();
      dark.addEventListener("change", paint);
    }
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    fillCurrencies();
    if (!IS_APP && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    const configured = cfg.supabaseUrl && cfg.supabaseAnonKey && !/YOUR-/.test(cfg.supabaseUrl + cfg.supabaseAnonKey);
    if (!configured) { showScreen("notConfigured"); return; }
    if (!window.supabase) { showScreen("loadFailed"); return; }

    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
        ...(NS !== "punchcard" ? { storageKey: NS + "-auth" } : {}) },
    });
    sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") { recovering = true; showScreen("newPassForm"); return; }
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && user && session && session.user.id === user.id) {
        authed = true; flush(); return;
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
  boot();
})();
