/* Verdiento, project website. © 2026 Uttam Muthukrishnan. All rights reserved.
   German texts sit next to the English ones as data-de. Amounts come from the app's own calculator and yearly files. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  let saved = null; try { saved = localStorage.getItem("paydial.lang"); } catch { /* private mode */ }
  const lang = saved === "de" || saved === "en" ? saved : /^de\b/i.test(navigator.language || "") ? "de" : "en", de = lang === "de", locale = de ? "de-DE" : "en-GB";
  document.documentElement.lang = lang;
  if (de) {
    document.title = "Verdiento: wissen, was auf dem Konto ankommt. Und wann.";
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
  const EUR = [0, 2].map((d) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d })), eur = (n, d = 0) => EUR[d ? 1 : 0].format(n), TWO = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const body = document.body, scenes = all(".scene"), slides = scenes.filter((s) => !s.matches(".aside")), on = () => body.classList.contains("present");
  let rates = null, list = [];

  // Headlines rise word by word. The words stay plain text, so they are read and copied as before.
  all("main h1, main h2:not(#h-problem)").forEach((h) => { const words = h.textContent.split(" "); h.textContent = ""; words.forEach((w, k) => { const o = document.createElement("span"), i = document.createElement("span"); o.className = "w"; i.textContent = w; i.style.transitionDelay = k * 45 + "ms"; o.append(i); if (k) h.append(" "); h.append(o); }); });
  body.classList.add("moves");

  /* ---------- motion: can be paused, and starts paused for people who ask their device for less ---------- */
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches; let still = calm;
  const showStill = () => { body.classList.toggle("still", still); $("#still").setAttribute("aria-pressed", String(still)); };
  showStill();
  // The section being looked at. Its own small show runs, the others rest.
  let here = null; const shows = {};
  const enter = (id) => { if (here === id) return; const old = here; here = id; if (shows[old] && shows[old].out) shows[old].out(); $("#" + id).classList.add("seen"); if (shows[id] && !still) shows[id].in(); all(".bar nav a").forEach((a) => { if (a.hash === "#" + id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }); };
  const bar = $(".bar"), read = $("#read");
  const look = () => {
    if (on()) return;
    const y = scrollY, h = innerHeight, max = document.documentElement.scrollHeight - h, steer = follow(), s = scenes.find((x) => { const b = x.getBoundingClientRect(); return b.top <= h * .55 && b.bottom > h * .55; });
    bar.classList.toggle("solid", y > 40); read.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, y / max)) : 0})`; if (steer) steer(); if (s && ready) enter(s.id);
  };
  let ready = still; const begin = () => { if (!ready) { ready = true; look(); } }; // the opening starts once its first pictures are drawn, so its cards don't stutter on the way in
  (function draw(k) { if (k) requestAnimationFrame(() => draw(k - 1)); else begin(); })(4); setTimeout(begin, 900);
  let due = 0; const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; look(); }); }; // everything is read first and written after, once per picture
  addEventListener("scroll", soon, { passive: true }); addEventListener("resize", soon);
  // Only what is on the screen moves. The rest waits, which keeps scrolling smooth and saves battery.
  const awake = new IntersectionObserver((l) => l.forEach((e) => { e.target.classList.toggle("off", !e.isIntersecting); if (e.target === tall) appRest(!e.isIntersecting); }), { rootMargin: "15% 0px" });
  // The same speed on every screen, whether it draws 60 or 144 pictures a second.
  const ease = (last, now, ms) => 1 - Math.exp(-Math.min(64, last ? now - last : 16) / ms);
  $("#still").addEventListener("click", () => { still = !still; showStill(); glide(); const s = shows[here]; if (s) (still ? s.out : s.in)?.(); });
  // Counts an amount up or down to its new value.
  const tween = (el, to, write) => { const from = Number(el.dataset.v || 0), id = (el.run = (el.run || 0) + 1), t0 = performance.now(); el.dataset.v = to; if (still || document.hidden) { write(to); return; } const f = (t) => { if (el.run !== id) return; const k = Math.min(1, Math.max(0, t - t0) / 350); write(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };

  /* ---------- the menu on small screens ---------- */
  const menuBtn = $("#menu"), entries = all("#nav > *"); entries.forEach((e, k) => e.style.setProperty("--i", k));
  const menu = (open, back) => { if (open === body.classList.contains("menu")) return; body.classList.toggle("menu", open); menuBtn.setAttribute("aria-expanded", String(open)); all("main, .foot, .chat, .chat-fab").forEach((e) => { e.inert = open; }); if (open) entries[0].focus({ preventScroll: true }); else if (back) menuBtn.focus({ preventScroll: true }); };
  menuBtn.addEventListener("click", () => menu(!body.classList.contains("menu"), true));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false, true); });
  document.addEventListener("click", (e) => { if (e.target.closest("#nav a, .bar .mark")) menu(false); });
  matchMedia("(min-width: 1121px)").addEventListener("change", () => menu(false));

  /* ---------- the opening: two paydays in space ---------- */
  // They lean towards the pointer and drift apart on the way down. Everything eases to its place and then rests.
  const stage = $("#stage"), aim = { x: 0, y: 0, s: 0 }, pos = { x: 0, y: 0, s: 0 }; let gliding = 0, drew = 0;
  function glide() { if (!gliding) gliding = requestAnimationFrame(drift); }
  function drift(now) {
    gliding = 0; const k0 = ease(drew, now, 185); drew = now; if (still) { aim.x = aim.y = aim.s = pos.x = pos.y = pos.s = 0; }
    let far = false; for (const k in pos) { pos[k] += (aim[k] - pos[k]) * k0; if (Math.abs(aim[k] - pos[k]) > .0008) far = true; else pos[k] = aim[k]; stage.style.setProperty("--" + k, pos[k].toFixed(4)); }
    if (far) glide(); else drew = 0;
  }
  if (matchMedia("(hover: hover)").matches) $("#start").addEventListener("pointermove", (e) => { aim.x = e.clientX / innerWidth * 2 - 1; aim.y = e.clientY / innerHeight * 2 - 1; glide(); });
  addEventListener("scroll", () => { if (scrollY < innerHeight * 1.5) { aim.s = Math.min(1, scrollY / innerHeight); glide(); } }, { passive: true });

  // The name: the two words stand as far apart as the letters between them are wide.
  const fuse = $("#fuse"), between = fuse.querySelector(".ko"), apart = () => { const r = document.createRange(); r.selectNodeContents(between); fuse.style.setProperty("--d", (r.getBoundingClientRect().width / parseFloat(getComputedStyle(fuse).fontSize) + .22).toFixed(3) + "em"); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(apart); else apart();

  // What Verdiento covers: takes turns until someone picks one.
  const keyBtns = all("#keys button"), covers = all(".cover"); let cover = 0, coverTimer = 0, chosen = false;
  const showCover = (k) => { cover = k; keyBtns.forEach((b, i) => { b.setAttribute("aria-pressed", String(i === k)); b.classList.remove("run"); }); covers.forEach((c, i) => c.classList.toggle("on", i === k)); };
  const nextCover = () => { clearTimeout(coverTimer); if (chosen || still) return; void body.offsetWidth; keyBtns[cover].classList.add("run"); coverTimer = setTimeout(() => { showCover((cover + 1) % covers.length); nextCover(); }, 4500); };
  keyBtns.forEach((b, k) => b.addEventListener("click", () => { chosen = true; clearTimeout(coverTimer); showCover(k); }));
  shows.start = { in: nextCover, out() { clearTimeout(coverTimer); keyBtns.forEach((b) => b.classList.remove("run")); } };

  /* ---------- three payouts ---------- */
  const bars = all("#same dd[data-net]"), losses = all("#same .loss span"), gross = $("#gRange"), same = $("#same"), KIND = [["student", 1], ["employee", 1], ["employee", 6]];
  const setBar = (dd, net, of = 1000) => { dd.querySelector("i").style.setProperty("--w", net / of); tween(dd.querySelector("b"), net, (v) => { dd.querySelector("b").textContent = eur(v); }); losses[bars.indexOf(dd)].textContent = de ? `${eur(of - net)} Abzüge` : `${eur(of - net)} taken off`; };
  function payouts() {
    const g = Number(gross.value); gross.setAttribute("aria-valuetext", eur(g));
    if (!rates) { bars.forEach((dd) => setBar(dd, Number(dd.dataset.net))); return; }
    $("#h-problem").textContent = de ? `Dieselben ${eur(g)} brutto. Drei verschiedene Auszahlungen.` : `The same ${eur(g)} gross. Three different payouts.`;
    bars.forEach((dd, k) => setBar(dd, Math.round(GermanPayroll.calculate({ state: "BE", age: 25, children: 0, gross: g, category: KIND[k][0], taxClass: KIND[k][1] }, rates).monthly.net), g));
  }
  bars.forEach((dd) => setBar(dd, Number(dd.dataset.net)));
  gross.addEventListener("input", payouts);
  shows.problem = { in() { // the three amounts part in front of the audience
    same.classList.add("go"); bars.forEach((dd) => dd.querySelector("i").style.setProperty("--w", 1)); void body.offsetWidth; same.classList.remove("go"); setTimeout(payouts, 350); } };

  /* ---------- how many people this is for ---------- */
  const sizes = all("#sizes dd"), mil = (v) => TWO.format(v) + (de ? " Mio." : " million"), share = $("#mRange");
  const count = (dd) => tween(dd, Number(dd.dataset.n), (v) => { dd.textContent = mil(v); });
  function reach() { const v = Number(share.value), p = new Intl.NumberFormat(locale).format(v) + (de ? " %" : "%"), n = new Intl.NumberFormat(locale).format(Math.round(v / 100 * 4.70e6)); $("#mOut").textContent = de ? `${p} sind ${n} Menschen` : `${p} is ${n} people`; share.setAttribute("aria-valuetext", p); }
  sizes.forEach((dd) => { dd.dataset.v = dd.dataset.n; dd.textContent = mil(Number(dd.dataset.n)); });
  share.addEventListener("input", reach); reach();
  shows.market = { in() { sizes.forEach((dd) => { dd.dataset.v = 0; count(dd); }); } };

  /* ---------- three ways to earn: they take turns until someone picks one ---------- */
  const ways = all("#ways button"), panes = all(".pane"); let way = 0, wayTimer = 0, picked = false;
  const pick = (k) => { way = k; ways.forEach((b, i) => { b.classList.remove("run"); if (i === k) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); }); panes.forEach((e, i) => e.classList.toggle("on", i === k)); };
  const turn = () => { void body.offsetWidth; ways[way].classList.add("run"); wayTimer = setTimeout(() => { pick((way + 1) % 3); turn(); }, 9000); };
  ways.forEach((b, k) => b.addEventListener("click", () => { picked = true; clearTimeout(wayTimer); pick(k); }));
  shows.business = { in() { if (!picked) { pick(way); turn(); } }, out() { clearTimeout(wayTimer); ways.forEach((b) => b.classList.remove("run")); } };

  /* ---------- the dial: a month you can fill in yourself ---------- */
  // Days worked: day -> [hours, job]. Job 0 = working student, 1 = minijob.
  const RATE = [17.2, 14.6], work = new Map([[1, 6, 0], [3, 5, 0], [5, 6, 1], [8, 6, 0], [10, 5, 0], [12, 6, 1], [15, 6, 0], [17, 5, 0], [19, 6, 1], [22, 6, 0], [24, 5, 0], [26, 6, 1], [29, 6, 0], [31, 5, 0]].map(([d, h, k]) => [d, [h, k]]));
  const svg = $("#dial"), range = $("#dRange"), fills = [];
  const at = (r, a) => [200 + r * Math.sin(a), 200 - r * Math.cos(a)].map((n) => n.toFixed(2)).join(" ");
  const seg = (day, r0, r1) => { const s = Math.PI * 2 / 31, a = (day - 1) * s + .018, b = day * s - .018; return `M${at(r0, a)}L${at(r1, a)}A${r1} ${r1} 0 0 1 ${at(r1, b)}L${at(r0, b)}A${r0} ${r0} 0 0 0 ${at(r0, a)}Z`; };
  const make = (tag, o, text, into = svg) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in o) e.setAttribute(k, o[k]); if (text) e.textContent = text; into.append(e); return e; };
  for (let d = 1; d <= 31; d++) {
    const g = make("g", { class: "day" }); make("path", { d: seg(d, 138, 194), class: "d" }, "", g); fills[d] = make("path", {}, "", g);
    const [x, y] = at(124, (d - .5) * Math.PI * 2 / 31).split(" "); make("text", { x, y }, String(d), g);
    g.addEventListener("click", () => change(d));
  }
  const hand = make("path", { d: "M200 2A198 198 0 0 1 221 3.2", class: "hand" });
  const paint = (d) => { const s = work.get(d); if (s) fills[d].setAttribute("d", seg(d, 138, 138 + 56 * s[0] / 8)); fills[d].setAttribute("class", "f" + (s && s[1] ? " b" : "")); };
  for (let d = 1; d <= 31; d++) paint(d);
  // The same ring, small: on the cards with the days of that job, and between the words that run past.
  const ring = (el, lit) => { for (let d = 1; d <= 31; d++) make("path", { d: seg(d, 118, 194), class: lit(d) ? "l" : "" }, "", el); };
  all("#stage svg").forEach((el, k) => ring(el, (d) => work.has(d) && work.get(d)[1] === k));
  all("#runLine svg").forEach((el, k) => ring(el, (d) => d <= 6 + k * 5));
  $("#runLine").append(...[...$("#runLine").children].map((e) => e.cloneNode(true)));
  const nets = (sums) => ["student", "minijob"].map((category, k) => GermanPayroll.calculate({ taxClass: 1, state: "BE", age: 25, children: 0, category, gross: sums[k] }, rates).monthly.net), pay = (sums) => nets(sums)[0] + nets(sums)[1];
  function cards() { // the paydays on the cards: calculated like everything else, with the next 15th and the next 1st
    const sums = [0, 0]; work.forEach(([n, k]) => { sums[k] += n * RATE[k]; }); const [a, b] = nets(sums), t = new Date(), y = t.getFullYear(), m = t.getMonth(), amounts = all("#stage b"), days = all("#stage small");
    [a, b, a + b].forEach((v, k) => { amounts[k].textContent = eur(v); });
    // the same figures in the overview
    const f1 = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }), max = rates.minijob.limitMonthly;
    $("#lNow").textContent = eur(sums[1]); $("#lMax").textContent = de ? `von ${eur(max)}` : `of ${eur(max)}`; $(".t-limit .go").style.setProperty("--f", 100 - Math.min(100, sums[1] / max * 100));
    all("#tDays b").forEach((e, k) => { e.textContent = eur([a, b][k]); }); $("#tBoth").textContent = eur(a + b);
    const mine = [...work].filter(([, s]) => s[1] === 0), when = (d) => new Date(y, m, d).toLocaleDateString(locale, { day: "2-digit", month: "2-digit" });
    $("#tSheet").replaceChildren(...mine.slice(0, 4).map(([d, [n]]) => { const tr = document.createElement("tr"); [when(d), `09:00–${String(9 + n).padStart(2, "0")}:00`, f1.format(n) + " h"].forEach((x) => { const c = document.createElement("td"); c.textContent = x; tr.append(c); }); return tr; }));
    $("#tHours").textContent = mine.reduce((s, [, [n]]) => s + n, 0) + (de ? " Stunden" : " hours");
    [new Date(y, m + (t.getDate() >= 15 ? 1 : 0), 15), new Date(y, m + 1, 1)].forEach((d, k) => { const s = d.toLocaleDateString(locale, { day: "numeric", month: "long" }); all("#tDays small")[k].textContent = s; days[k].textContent = de ? `Zahltag ${s}` : `Payday ${s}`; });
  }
  function month(day) {
    const sums = [0, 0]; let h = 0; work.forEach(([n, k], d) => { fills[d].classList.toggle("on", d <= day); if (d <= day) { sums[k] += n * RATE[k]; h += n; } });
    hand.style.transform = `rotate(${day * 360 / 31 - 6}deg)`;
    $("#dDay").textContent = de ? `Nach Tag ${day}` : `After day ${day}`;
    if (rates) { const net = pay(sums); tween($("#dNet"), net, (v) => { $("#dNet").textContent = eur(v); }); range.setAttribute("aria-valuetext", `${$("#dDay").textContent}: ${eur(net)}`); }
    $("#dHours").textContent = de ? `netto für ${h} Stunden` : `net for ${h} hours`;
  }
  let run = 0, again = 0;
  const halt = () => { run++; clearTimeout(again); };
  function change(d) { // empty -> working student -> minijob -> empty
    halt(); const s = work.get(d); if (!s) work.set(d, [6, 0]); else if (!s[1]) work.set(d, [6, 1]); else work.delete(d);
    paint(d); range.value = 31; void svg.getBoundingClientRect(); month(31);
  }
  range.addEventListener("input", () => { halt(); month(Number(range.value)); });
  range.addEventListener("keydown", (e) => { if (e.key === "Enter") { const d = Number(range.value); change(d); range.value = d; month(d); } });
  function play() {
    halt(); if (still || !rates) { range.value = 31; month(31); return; }
    const id = run, t0 = performance.now(); let last = 0;
    const step = (t) => { if (id !== run) return; const d = Math.min(31, 1 + Math.floor(Math.max(0, t - t0) / 110)); if (d !== last) { last = d; range.value = d; month(d); } if (d < 31) requestAnimationFrame(step); else again = setTimeout(play, 7000); };
    requestAnimationFrame(step);
  }
  shows.month = { in: play, out() { halt(); range.value = 31; month(31); } };
  month(31);

  /* ---------- the live phone: the real app with made-up data, showing itself until someone takes over ---------- */
  const phone = $("#phone"), steps = all("#steps button"), shots = all("#phone img"); let frame = null, live = false, tried = false, at3 = 0, tourId = 0, taken = false, asked = 0;
  const doc = () => frame && frame.contentDocument, sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  function fit() { if (!frame) return; const k = phone.clientWidth / 390; frame.style.width = "390px"; frame.style.height = phone.clientHeight / k + "px"; frame.style.transform = `scale(${k})`; }
  // Starting the app takes a moment of work. It happens while the opening is being read, or else once the scrolling has come to rest. Until then the pictures show the same screens.
  let calmly = 0; const later = () => { clearTimeout(calmly); calmly = setTimeout(() => { removeEventListener("scroll", later); load(); }, 260); };
  const loadSoon = () => { if (!frame) { addEventListener("scroll", later, { passive: true }); later(); } };
  let hush = null, asleep = true; const appRest = (rest) => { asleep = rest; if (hush) hush.disabled = !rest; }; // its light and its dot rest while nobody can see them
  function load() {
    if (frame) return;
    frame = document.createElement("iframe"); frame.title = de ? "Verdiento-Demo mit erfundenen Daten" : "Verdiento demo with made-up data"; frame.src = "../../?demo";
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"); // the app in the phone can't take this page elsewhere
    phone.append(frame); fit(); new ResizeObserver(fit).observe(phone);
    frame.addEventListener("load", async () => {
      live = false; let d; try { d = doc(); if (!new URLSearchParams(d.location.search).has("demo")) { frame.classList.remove("on"); d.location.replace(new URL("../../?demo", location.href)); return; } } catch { frame.classList.remove("on"); return; }
      try { hush = new frame.contentWindow.CSSStyleSheet(); hush.replaceSync(".clock *::before, .dial::after { animation-play-state: paused !important; }"); d.adoptedStyleSheets = [...d.adoptedStyleSheets, hush]; appRest(asleep); } catch { hush = null; } // older browsers let them run
      d.addEventListener("pointerdown", (e) => { if (e.isTrusted) take(); }); d.addEventListener("keydown", keys);
      for (let n = 0; n < 100; n++) { const a = d.querySelector("#app"); if (a && !a.hidden && d.querySelector("#splash").hidden) { live = true; break; } await sleep(150); }
      if (!live) { if (!tried) { tried = true; await sleep(4000); d.location.reload(); } return; } // the pictures stay; a browser that still had an older app saved has the new one by now
      [d.documentElement, ...d.querySelectorAll("dialog, #askLog")].forEach((x) => { x.style.scrollbarWidth = "none"; }); // a phone shows no scroll bars
      await sleep(900); frame.classList.add("on"); if (at3) act(at3);
      // The first time a graphics card draws something, it has to prepare for it. For the phone that happens here: it slides in once from below, unseen, while the opening is being read, and not in the middle of scrolling.
      await sleep(700); if (scrollY < 40 && !on() && tall.getBoundingClientRect().top > innerHeight) { const show = $(".show"); show.classList.add("warm"); appRest(false); for (let y = 100; y >= 0 && scrollY < 40; y -= 2.5) { show.style.top = y + "vh"; await sleep(20); } show.style.top = ""; show.classList.remove("warm"); appRest(tall.classList.contains("off")); }
    });
  }
  const shield = $("#shield");
  shield.addEventListener("click", () => { load(); take(); shield.hidden = true; });
  phone.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") shield.hidden = false; });
  // On a large screen the section stays in place while its three steps go by with the scrolling.
  const tall = $("#product"), wide = matchMedia("(min-width: 901px) and (min-height: 600px)"), pinned = () => wide.matches && !on(); let part = -1;
  function follow() {
    if (!pinned()) return null; const r = tall.getBoundingClientRect(), p = Math.min(.9999, Math.max(0, -r.top / (r.height - innerHeight))), k = Math.floor(p * 3);
    return () => { steps.forEach((b, n) => b.style.setProperty("--p", Math.min(1, Math.max(0, p * 3 - n)).toFixed(3))); if (k !== part) { part = k; if (k !== at3) step(k); } };
  }
  function take() { taken = true; tourId++; phone.dataset.taken = "1"; steps.forEach((b) => b.classList.remove("run")); }
  // Things done in the app must not pull the page's focus or scroll position away.
  const quietly = (f) => { const a = document.activeElement, y = scrollY; f(); if (document.activeElement === frame) { frame.blur(); if (a && a !== body && a !== frame) a.focus({ preventScroll: true }); } if (!on() && Math.abs(scrollY - y) > 200) scrollTo({ top: y, behavior: "instant" }); };
  const QUESTIONS = de ? ["Wie lang muss meine Pause sein?", "Wie hoch ist der Mindestlohn?", "Wann ist mein nächster Zahltag?"] : ["How long must my break be?", "What is the minimum wage?", "When do I get paid next?"];
  async function act(k) {
    if (!live) return; const d = doc(), win = frame.contentWindow, id = ++act.id;
    quietly(() => { d.querySelectorAll("dialog[open]").forEach((x) => x.close()); });
    if (k === 0) win.scrollTo({ top: 0, behavior: still ? "instant" : "smooth" });
    if (k === 1) win.scrollTo({ top: d.querySelector("#paydays").getBoundingClientRect().top + win.scrollY - 14, behavior: still ? "instant" : "smooth" });
    if (k === 2) {
      quietly(() => d.querySelector("[data-ask]").click()); await sleep(700);
      const box = d.querySelector("#askBox"), q = QUESTIONS[asked++ % QUESTIONS.length];
      for (let n = 1; n <= q.length; n++) { if (id !== act.id) return; box.value = q.slice(0, n); await sleep(still ? 0 : 45); }
      if (id === act.id) quietly(() => d.querySelector("#askSend").click());
    }
  }
  act.id = 0;
  function step(k) { at3 = k; steps.forEach((b, n) => { if (n === k) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); b.classList.remove("run"); }); shots.forEach((x, n) => x.classList.toggle("on", n === k)); phone.dataset.at = k; act(k); }
  async function tour() { const id = ++tourId; if (pinned()) { act(at3); return; } for (let k = at3; id === tourId && !taken && !still; k = (k + 1) % 3) { step(k); void phone.offsetWidth; steps[k].classList.add("run"); await sleep(9000); } }
  steps.forEach((b, k) => b.addEventListener("click", () => { load(); take(); step(k); }));
  shows.product = { in() { if (on()) load(); else loadSoon(); tour(); }, out() { tourId++; act.id++; steps.forEach((b) => b.classList.remove("run")); } };
  new IntersectionObserver((e, o) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); loadSoon(); } }, { rootMargin: "1200px" }).observe(phone);
  if (!(navigator.connection && navigator.connection.saveData)) addEventListener("load", () => setTimeout(() => { if (scrollY < 40) loadSoon(); }, 2600)); // not for people who save mobile data

  /* ---------- the overview: its columns pass at slightly different speeds ---------- */
  const mosaic = $("#mosaic"), pace = { at: 0, to: 0, id: 0, last: 0 };
  const paceStep = (now) => { pace.id = 0; pace.at = still ? 0 : pace.at + (pace.to - pace.at) * ease(pace.last, now, 160); pace.last = now; mosaic.style.setProperty("--m", pace.at.toFixed(4)); if (Math.abs(pace.to - pace.at) > .002 && !still) pace.id = requestAnimationFrame(paceStep); else pace.last = 0; };
  addEventListener("scroll", () => { if (on()) return; const r = mosaic.getBoundingClientRect(); if (r.bottom < -200 || r.top > innerHeight + 200) return; pace.to = Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight)); if (!pace.id) pace.id = requestAnimationFrame(paceStep); }, { passive: true });
  // One answer open at a time.
  const asks = all("#faq details"); asks.forEach((x) => x.addEventListener("toggle", () => { if (x.open) asks.forEach((o) => { if (o !== x) o.open = false; }); }));

  /* ---------- what leaves the device ---------- */
  const lane = $("#lane"), items = all("#lane .box button"), say = $("#laneSay"); let laneTimer = 0, laneAt = 0, flight = null;
  function send(b, spoken) {
    const goes = !!b.dataset.go, a = b.getBoundingClientRect(), box = lane.getBoundingClientRect(), wire = $(".wire").getBoundingClientRect(), srv = goes ? all("#arrived span")[items.indexOf(b)] : null;
    items.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); say.setAttribute("aria-live", spoken ? "polite" : "off");
    say.textContent = b.textContent + ": " + (goes ? (de ? "wird verschlüsselt an Ihr Konto übertragen." : "sent encrypted to your account.") : (de ? "bleibt auf dem Gerät." : "stays on the device."));
    if (flight) { flight.cancel(); flight = null; } all("#lane .token").forEach((x) => x.remove());
    if (still) return;
    const tok = document.createElement("span"); tok.className = "token"; tok.textContent = b.textContent; tok.setAttribute("aria-hidden", "true"); lane.append(tok);
    const p = (r) => `translate(${r.left - box.left}px, ${r.top - box.top}px)`, from = p(a), down = wire.height > wire.width;
    const edge = down ? `translate(${wire.left - box.left - a.width / 2}px, ${wire.top - box.top - a.height * .8}px)` : `translate(${wire.left - box.left - a.width * .8}px, ${wire.top - box.top - a.height / 2}px)`;
    flight = tok.animate(goes ? [{ transform: from }, { transform: edge, offset: .4, easing: "ease-in-out" }, { transform: p(srv.getBoundingClientRect()) }] : [{ transform: from }, { transform: edge, offset: .4, easing: "ease-out" }, { transform: edge, offset: .55 }, { transform: from }], { duration: 1700, easing: "ease-in-out" });
    flight.onfinish = () => { tok.remove(); if (srv) srv.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 400 }); };
  }
  items.forEach((b) => b.addEventListener("click", () => { clearInterval(laneTimer); laneTimer = -1; send(b, true); }));
  // From shifts to an invoice to money: plays through when it comes into view, or on a click.
  const billBox = $("#billBox"), billSteps = all("#billSteps button"); let billTimer = 0, billAt = 0;
  billBox.querySelectorAll("[data-eur]").forEach((b) => { b.textContent = new Intl.NumberFormat(document.documentElement.lang === "de" ? "de-DE" : "en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(b.dataset.eur); });
  const bill = (k) => { billAt = k; billBox.dataset.s = k; billSteps.forEach((b, i) => { if (i === k) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); b.classList.remove("run"); }); };
  billSteps.forEach((b, i) => b.addEventListener("click", () => { clearTimeout(billTimer); bill(i); }));
  const billNext = () => { clearTimeout(billTimer); if (billAt < 2) billTimer = setTimeout(() => { bill(billAt + 1); billNext(); }, 2600); };
  shows.bill = { in() { bill(0); billNext(); }, out() { clearTimeout(billTimer); } };
  if (calm) bill(2);

  shows.trust = { in() { if (laneTimer === -1) return; const next = () => send(items[laneAt++ % items.length]); clearInterval(laneTimer); next(); laneTimer = setInterval(next, 3400); }, out() { if (laneTimer !== -1) clearInterval(laneTimer); } };

  /* ---------- figures ---------- */
  const get = async (p) => { const r = await fetch("../../api/v1/" + p); if (!r.ok) throw new Error(p); return r.json(); };
  (async () => {
    const years = (await get("index.json")).countries.DE.years, y = new Date().getFullYear();
    const now = Object.keys(years).map(Number).filter((n) => n <= y).sort((a, b) => a - b).pop();
    list = await Promise.all([now, now + 1].filter((n) => years[n]).map((n) => get(years[n])));
    rates = list[0]; $("#ruleYear").textContent = rates.year;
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
    payouts(); month(31); cards(); if (here === "month" && !still) play();
  })().catch(() => { $("#figs").parentElement.hidden = true; $("#month").hidden = true; stage.hidden = true; $(".gross").hidden = true; }); // the rest of the page doesn't depend on it

  /* ---------- presentation mode ---------- */
  const deck = $("#deck"); let n = 0;
  function go(i) {
    n = Math.max(0, Math.min(slides.length - 1, i));
    slides.forEach((s, k) => { s.classList.toggle("here", k === n); s.classList.toggle("back", k < n); });
    $("#count").textContent = `${n + 1} / ${slides.length}`; $("#far").style.transform = `scaleX(${(n + 1) / slides.length})`; $("#prev").disabled = n === 0; $("#next").disabled = n === slides.length - 1;
    history.replaceState(null, "", "#" + slides[n].id);
    if (document.activeElement !== $("#next")) (n === slides.length - 1 ? $("#prev") : $("#next")).focus({ preventScroll: true }); // the clicker keeps working after a slider or the phone was used
    enter(slides[n].id);
  }
  function start() {
    const top = slides.findIndex((s) => s.getBoundingClientRect().bottom > innerHeight / 2);
    load(); if (here && shows[here] && shows[here].out) shows[here].out(); here = null;
    body.classList.add("present"); deck.hidden = $("#far").parentElement.hidden = false; go(Math.max(0, top)); slides.forEach((s) => { s.scrollTop = 0; });
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  function stop() {
    if (!on()) return;
    body.classList.remove("present"); deck.hidden = $("#far").parentElement.hidden = true; slides[n].scrollIntoView({ behavior: "instant" }); ($("#present").offsetParent ? $("#present") : menuBtn).focus({ preventScroll: true }); look();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  all("#present, [data-present]").forEach((b) => b.addEventListener("click", () => { menu(false); start(); })); $("#leave").addEventListener("click", stop);
  $("#prev").addEventListener("click", () => go(n - 1)); $("#next").addEventListener("click", () => go(n + 1));
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) stop(); });
  function keys(e) { // also listens inside the phone, so the clicker works after someone tapped the app
    if (!on() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") { stop(); return; }
    if (e.target.matches("input, textarea, select") && !/^Page/.test(e.key)) return; // sliders and text boxes keep their own keys, clickers send Page keys
    const to = { ArrowRight: n + 1, ArrowDown: n + 1, PageDown: n + 1, ArrowLeft: n - 1, ArrowUp: n - 1, PageUp: n - 1, Home: 0, End: slides.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
    else if (e.key === " " && !e.target.closest("button, a")) { e.preventDefault(); go(n + 1); }
  }
  document.addEventListener("keydown", keys);
  // Swipe on a tablet or phone.
  let x0 = null;
  document.addEventListener("touchstart", (e) => { x0 = on() && !e.target.closest("input") ? e.touches[0].clientX : null; }, { passive: true });
  document.addEventListener("touchend", (e) => { if (x0 === null) return; const d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 60) go(n + (d < 0 ? 1 : -1)); });
  look(); all(".scene, .run-line").forEach((x) => awake.observe(x));
})();
