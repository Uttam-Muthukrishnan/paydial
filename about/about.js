/* Paydial, project website. © 2026 Uttam Muthukrishnan. All rights reserved.
   German texts sit next to the English ones as data-de. Amounts come from the app's own calculator and yearly files. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  let saved = null; try { saved = localStorage.getItem("paydial.lang"); } catch { /* private mode */ }
  const lang = saved === "de" || saved === "en" ? saved : /^de\b/i.test(navigator.language || "") ? "de" : "en", de = lang === "de", locale = de ? "de-DE" : "en-GB";
  document.documentElement.lang = lang;
  if (de) {
    document.title = "Paydial: wissen, was auf dem Konto ankommt. Und wann.";
    all("[data-de]").forEach((e) => { e.textContent = e.dataset.de; });
    all("[data-de-label]").forEach((e) => e.setAttribute("aria-label", e.dataset.deLabel));
    all("[data-de-alt]").forEach((e) => { e.alt = e.dataset.deAlt; });
    all("[data-shot]").forEach((e) => { e.src = `img/${e.dataset.shot}-de.webp`; });
  }
  all("[data-lang]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    b.addEventListener("click", () => { if (b.dataset.lang === lang) return; try { localStorage.setItem("paydial.lang", b.dataset.lang); } catch { /* ignore */ } location.reload(); });
  });
  if (location.pathname.includes("/paydial-preview/")) $("#qr").src = "img/qr-preview.svg";
  const eur = (n, d = 0) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- three payouts ---------- */
  const bars = all("#same dd");
  const setBar = (dd, net) => { dd.querySelector("i").style.setProperty("--w", net / 1000); dd.querySelector("b").textContent = eur(net); };
  bars.forEach((dd) => setBar(dd, Number(dd.dataset.net)));

  /* ---------- the dial ---------- */
  // Days worked: [day, hours, job]. 0 = working student job, 1 = minijob.
  const DAYS = [[1, 6, 0], [3, 5, 0], [5, 6, 1], [8, 6, 0], [10, 5, 0], [12, 6, 1], [15, 6, 0], [17, 5, 0], [19, 6, 1], [22, 6, 0], [24, 5, 0], [26, 6, 1], [29, 6, 0], [31, 5, 0]], RATE = [17.2, 14.6];
  const svg = $("#dial"), range = $("#dRange"), fills = [];
  const at = (r, a) => [200 + r * Math.sin(a), 200 - r * Math.cos(a)].map((n) => n.toFixed(2)).join(" ");
  const seg = (day, r0, r1) => { const s = Math.PI * 2 / 31, a = (day - 1) * s + .018, b = day * s - .018; return `M${at(r0, a)}L${at(r1, a)}A${r1} ${r1} 0 0 1 ${at(r1, b)}L${at(r0, b)}A${r0} ${r0} 0 0 0 ${at(r0, a)}Z`; };
  const make = (tag, o, text) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in o) e.setAttribute(k, o[k]); if (text) e.textContent = text; svg.append(e); return e; };
  for (let d = 1; d <= 31; d++) {
    make("path", { d: seg(d, 138, 194), class: "d" });
    const w = DAYS.find((x) => x[0] === d);
    if (w) fills.push([d, make("path", { d: seg(d, 138, 138 + 56 * w[1] / 8), class: "f" + (w[2] ? " b" : "") })]);
    const [x, y] = at(124, (d - .5) * Math.PI * 2 / 31).split(" "); make("text", { x, y }, String(d));
  }
  let rates = null;
  function month(day) {
    const done = DAYS.filter((x) => x[0] <= day), gross = [0, 1].map((j) => done.filter((x) => x[2] === j).reduce((a, x) => a + x[1] * RATE[j], 0));
    fills.forEach(([d, e]) => e.classList.toggle("on", d <= day));
    $("#dDay").textContent = de ? `Nach Tag ${day}` : `After day ${day}`;
    const base = { taxClass: 1, state: "BE", age: 25, children: 0 };
    $("#dNet").textContent = rates ? eur(GermanPayroll.calculate({ ...base, category: "student", gross: gross[0] }, rates).monthly.net + GermanPayroll.calculate({ ...base, category: "minijob", gross: gross[1] }, rates).monthly.net) : "";
    const h = done.reduce((a, x) => a + x[1], 0);
    $("#dHours").textContent = de ? `netto für ${h} Stunden` : `net for ${h} hours`;
    range.setAttribute("aria-valuetext", `${$("#dDay").textContent}: ${$("#dNet").textContent}`);
  }
  let run = 0;
  range.addEventListener("input", () => { run++; month(Number(range.value)); });
  function play() {
    const id = ++run, t0 = performance.now();
    if (calm) { range.value = 31; month(31); return; }
    const step = (t) => { if (id !== run) return; const d = Math.min(31, 1 + Math.floor(Math.max(0, t - t0) / 85)); if (Number(range.value) !== d || d === 1) { range.value = d; month(d); } if (d < 31) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  month(31);

  /* ---------- figures ---------- */
  const get = async (p) => { const r = await fetch("../api/v1/" + p); if (!r.ok) throw new Error(p); return r.json(); };
  (async () => {
    const years = (await get("index.json")).countries.DE.years, y = new Date().getFullYear();
    const now = Object.keys(years).map(Number).filter((n) => n <= y).sort((a, b) => a - b).pop();
    const list = await Promise.all([now, now + 1].filter((n) => years[n]).map((n) => get(years[n])));
    rates = list[0];
    const dec = (n) => eur(n, Number.isInteger(n) ? 0 : 2);
    const rows = [
      [de ? "Mindestlohn pro Stunde" : "Minimum wage per hour", (r) => eur(r.minimumWage, 2)],
      [de ? "Minijob-Grenze pro Monat" : "Minijob limit per month", (r) => dec(r.minijob.limitMonthly)],
      [de ? "Beitragsgrenze Rente pro Monat" : "Pension ceiling per month", (r) => dec(r.socialInsurance.pension.ceilingMonthly)],
      [de ? "Pflegezuschlag ohne Kinder" : "Care surcharge without children", (r) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(r.socialInsurance.care.childlessSurcharge)],
      [de ? "Grundfreibetrag pro Jahr" : "Basic tax allowance per year", (r) => (r.status === "provisional" ? (de ? "noch offen" : "not decided") : dec(r.incomeTax.basicAllowance))],
    ];
    const cell = (tag, text, scope) => { const c = document.createElement(tag); c.textContent = text; if (scope) c.scope = scope; return c; };
    $("#figs thead tr").append(...list.map((r) => cell("th", String(r.year), "col")));
    rows.forEach(([n, f]) => { const tr = document.createElement("tr"); tr.append(cell("th", n, "row"), ...list.map((r) => cell("td", f(r)))); $("#figs tbody").append(tr); });
    $("#checked").textContent = new Date(list.map((r) => r.updated).sort().pop() + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
    play();
  })().catch(() => { $("#figs").parentElement.hidden = true; $(".dial").hidden = true; }); // the rest of the page doesn't depend on it

  /* ---------- presentation mode ---------- */
  const scenes = all(".scene"), body = document.body, deck = $("#deck"); let n = 0;
  const on = () => body.classList.contains("present");
  function go(i) {
    n = Math.max(0, Math.min(scenes.length - 1, i));
    scenes.forEach((s, k) => s.classList.toggle("here", k === n));
    $("#count").textContent = `${n + 1} / ${scenes.length}`; $("#prev").disabled = n === 0; $("#next").disabled = n === scenes.length - 1;
    history.replaceState(null, "", "#" + scenes[n].id);
    if (n === 0 && rates) play();
    if (scenes[n].id === "problem" && !calm) { // the three amounts part in front of the audience
      bars.forEach((dd) => dd.querySelector("i").style.setProperty("--w", 1)); void body.offsetWidth;
      setTimeout(() => bars.forEach((dd) => setBar(dd, Number(dd.dataset.net))), 350);
    }
  }
  function start() {
    const top = scenes.findIndex((s) => s.getBoundingClientRect().bottom > innerHeight / 2);
    all("img[loading]").forEach((i) => { i.loading = "eager"; });
    body.classList.add("present"); deck.hidden = false; go(Math.max(0, top)); $("#next").focus({ preventScroll: true });
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  function stop() {
    if (!on()) return;
    body.classList.remove("present"); deck.hidden = true; scenes[n].scrollIntoView({ behavior: "instant" }); $("#present").focus({ preventScroll: true });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  $("#present").addEventListener("click", start); $("#leave").addEventListener("click", stop);
  $("#prev").addEventListener("click", () => go(n - 1)); $("#next").addEventListener("click", () => go(n + 1));
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) stop(); });
  document.addEventListener("keydown", (e) => {
    if (!on() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") { stop(); return; }
    if (e.target.id === "dRange" && /^(Arrow|Home|End|Page)/.test(e.key)) return; // the slider keeps its own keys
    const to = { ArrowRight: n + 1, ArrowDown: n + 1, PageDown: n + 1, ArrowLeft: n - 1, ArrowUp: n - 1, PageUp: n - 1, Home: 0, End: scenes.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
    else if (e.key === " " && !e.target.closest("button, a")) { e.preventDefault(); go(n + 1); }
  });
  // Swipe on a tablet or phone.
  let x0 = null;
  document.addEventListener("touchstart", (e) => { x0 = on() && e.target.id !== "dRange" ? e.touches[0].clientX : null; }, { passive: true });
  document.addEventListener("touchend", (e) => { if (x0 === null) return; const d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 60) go(n + (d < 0 ? 1 : -1)); });
})();
