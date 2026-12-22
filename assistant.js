/* Paydial — © 2026 Uttam Muthukrishnan. All rights reserved.
   The assistant. Three kinds of answer, always labelled:
   1. "From your data": worked out on this device from your own shifts. Never sent anywhere.
   2. "Checked": the answer book (api/v1/rules/de.json). Every answer has its official source and the date it was
      checked; once an answer is past its review date it says so instead of claiming to be current.
   3. "AI": only if the owner has set up the server (config.js, assistantUrl), you're signed in and you've agreed.
      It searches official German websites and must cite them; an answer without an official source is marked.
   Texts here are in both languages, so the whole panel is translate="no". */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const dialog = $("#askDialog");
  if (!dialog) return;
  const de = !!(window.PaydialI18n && window.PaydialI18n.lang === "de"), L = de ? "de" : "en", locale = de ? "de-DE" : "en-GB";
  const cfg = window.PUNCHCARD_CONFIG || {};
  const app = () => window.PaydialApp || {};
  const T = de ? {
    title: "Fragen Sie Paydial", sub: "Zu Lohn, Steuern und Arbeitsrecht in Deutschland, mit Quelle.", label: "Ihre Frage", ph: "z. B. Wie lang muss meine Pause sein?",
    send: "Senden", close: "Schließen", tries: "Häufig gefragt", mine: "Aus Ihren Daten, nur auf diesem Gerät", checked: "Geprüft am", stale: "Prüfung fällig, bitte Quelle ansehen. Zuletzt geprüft am",
    source: "Quelle", sources: "Quellen", ai: "KI-Antwort mit amtlichen Quellen", aiNo: "KI-Antwort ohne amtliche Quelle. Bitte nicht darauf verlassen.", thinking: "Einen Moment", searching: "Suche auf amtlichen Seiten",
    foot: "Allgemeine Informationen, keine Steuer- oder Rechtsberatung.",
    none: "Dazu habe ich keine geprüfte Antwort, und raten möchte ich nicht. Hier finden Sie verlässliche Auskunft:",
    offline: "Die geprüften Antworten konnten nicht geladen werden. Prüfen Sie Ihre Verbindung.",
    askWeb: "Im Web nachsehen", consent: "Dafür wird Ihre Frage (nicht Ihre Schichten, Ihr Name oder Ihre E-Mail) an Anthropic in den USA gesendet, dort beantwortet und bis zu 30 Tage gespeichert. Bitte keine persönlichen Angaben eingeben.", agree: "Einverstanden, Frage senden", privacy: "Datenschutz",
    limit: "Sie haben heute alle KI-Fragen verbraucht. Die geprüften Antworten funktionieren weiter.", busy: "Die KI-Fragen für heute sind aufgebraucht. Die geprüften Antworten funktionieren weiter.",
    fail: "Die KI ist gerade nicht erreichbar. Versuchen Sie es später noch einmal.", refused: "Diese Frage kann ich nicht beantworten. Fragen Sie mich zu Lohn, Steuern oder Arbeitszeit.", cut: "Die Antwort wurde unterbrochen und ist unvollständig.",
    you: "Sie", me: "Paydial",
  } : {
    title: "Ask Paydial", sub: "About pay, tax and working rules in Germany, with the source.", label: "Your question", ph: "e.g. How long must my break be?",
    send: "Send", close: "Close", tries: "Often asked", mine: "From your data, on this device only", checked: "Checked on", stale: "Due for a review, please see the source. Last checked on",
    source: "Source", sources: "Sources", ai: "AI answer with official sources", aiNo: "AI answer without an official source. Please don't rely on it.", thinking: "One moment", searching: "Searching official websites",
    foot: "General information, not tax or legal advice.",
    none: "I don't have a checked answer to that, and I'd rather not guess. These offices can help:",
    offline: "The checked answers couldn't be loaded. Check your connection.",
    askWeb: "Look it up on the web", consent: "For this, your question (not your shifts, name or email) is sent to Anthropic in the USA, answered there and kept for up to 30 days. Please don't enter personal details.", agree: "I agree, send my question", privacy: "Privacy",
    limit: "You've used all of today's AI questions. The checked answers still work.", busy: "Today's AI questions are used up. The checked answers still work.",
    fail: "The AI can't be reached right now. Try again later.", refused: "I can't answer that one. Ask me about pay, tax or working hours.", cut: "The answer was interrupted and is incomplete.",
    you: "You", me: "Paydial",
  };
  const OFFICES = [["Minijob-Zentrale", "https://www.minijob-zentrale.de/"], ["Deutsche Rentenversicherung", "https://www.deutsche-rentenversicherung.de/"], [de ? "Bundesministerium für Arbeit und Soziales" : "Federal Ministry of Labour", "https://www.bmas.de/"], ["ELSTER", "https://www.elster.de/"]];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const link = (name, url) => { const a = el("a", "", name); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
  const date = (s) => new Date(s + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  $("#askTitle").textContent = T.title; $("#askSub").textContent = T.sub; $("#askFoot").textContent = T.foot;
  const form = $("#askForm"), box = form.question, log = $("#askLog"), tries = $("#askTries");
  $("#askLabel").textContent = T.label; box.placeholder = T.ph; $("#askSend").setAttribute("aria-label", T.send); $("#askClose").setAttribute("aria-label", T.close);
  document.querySelectorAll("[data-ask]").forEach((b) => { if (!b.textContent.trim()) { b.setAttribute("aria-label", T.title); b.title = T.title; } });

  /* ---------- the answer book ---------- */
  const lib = document.querySelector('script[src$="de-payroll.js"]');
  const base = lib ? lib.src.replace(/[^/]*$/, "") : "api/v1/";
  let book = null, loading = null;
  const json = async (p) => { const r = await fetch(base + p, { cache: "no-cache" }); if (!r.ok) throw new Error(p); return r.json(); };
  function load() {
    return loading || (loading = (async () => {
      const [rules, index] = await Promise.all([json("rules/de.json"), json("index.json")]);
      const years = index.countries.DE.years, y = new Date().getFullYear(), rates = {};
      const has = Object.keys(years).map(Number).sort((a, b) => a - b), now = has.filter((n) => n <= y).pop() || has[0];
      await Promise.all([now, now + 1].filter((n) => years[n]).map(async (n) => { rates[n] = await json(years[n]); }));
      book = { topics: rules.topics, now: rates[now], next: rates[now + 1] || null };
      return book;
    })().catch((e) => { loading = null; throw e; }));
  }
  const eur = (n) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  const pct = (n) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(n);
  const values = (r) => { const s = r.socialInsurance; return {
    minijob: eur(r.minijob.limitMonthly), minijobPension: pct(r.minijob.employeePensionRate), minWage: eur(Math.round(r.minimumWage * 100) / 100),
    midijobMin: eur(r.midijob.lowerMonthly), midijobMax: eur(r.midijob.upperMonthly), basicAllowance: eur(r.incomeTax.basicAllowance),
    pensionHalf: pct(s.pension.rate / 2), unemploymentHalf: pct(s.unemployment.rate / 2), healthHalf: pct((s.health.rate + s.health.averageAdditionalRate) / 2), careHalf: pct(s.care.rate / 2), childless: pct(s.care.childlessSurcharge),
  }; };
  // "{minijob}" is this year's figure; "{next:… {minijob} …}" appears only if next year's is known and different.
  function fill(text) {
    const now = values(book.now), nxt = book.next && values(book.next);
    const put = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k === "year" ? book.now.year : k === "nextYear" ? book.now.year + 1 : v[k] === undefined ? m : v[k]));
    text = text.replace(/ ?\{next:((?:[^{}]|\{\w+\})*)\}/g, (m, s) => {
      const keys = (s.match(/\{(\w+)\}/g) || []).map((k) => k.slice(1, -1)).filter((k) => k !== "nextYear");
      return nxt && keys.some((k) => nxt[k] !== now[k]) ? " " + put(s, nxt) : "";
    });
    return put(text, now).trim();
  }
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9,.\s-]/g, " ").replace(/[.,-](?=\s|$)|(^|\s)[.,-]/g, " ");
  const STOP = new Set("the a an is are am i my me do does can may to of in on for at and or if how what when which much many long be with from have has get it that this der die das den dem ein eine einen einer ist sind bin ich mein meine meinen mir mich zu im am auf fur und oder wenn wie was wann welche welcher viel lange kann darf muss mit von habe hat bekomme es sein bei pro paydial mean means bedeutet so high hoch".split(" "));
  const words = (s) => norm(s).split(/\s+/).filter((w) => w && !STOP.has(w));
  const alike = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));
  // Everyday words that fit almost any question: they help to choose between answers but never decide alone.
  const WEAK = new Set("two zwei one three drei four vier six sechs job jobs work working arbeit arbeiten gearbeitet day days tag tage year jahr time zeit get pay money geld change more mehr new neu next no not nicht back employer arbeitgeber germany deutschland now 2 4 8 10 20 week woche month monat hours stunden hour".split(" "));
  const CONTEXT = new Set("minijob mini paid bezahlt".split(" ")); // "sick in a minijob" is about being sick
  function find(q) {
    const qs = [...new Set(words(q))];
    if (!qs.length) return null;
    const sets = book.topics.map((t) => ({ t, key: [...new Set(words(t.words))], asks: [t.en.q, t.de.q].map((x) => [...new Set(words(x))]) }));
    const inKey = (s, w) => s.key.some((k) => alike(k, w)), inAsk = (s, w) => s.asks.some((l) => l.some((k) => alike(k, w)));
    // A word that fits few answers says more than one that fits many.
    const spread = new Map(qs.map((w) => [w, sets.filter((s) => inKey(s, w) || inAsk(s, w)).length]));
    const unknown = qs.filter((w) => !spread.get(w) && !WEAK.has(w) && !/^[\d.,]+$/.test(w)).length;
    const scored = sets.map((s) => {
      let score = 0, hits = 0, strong = 0;
      for (const w of qs) {
        const k = inKey(s, w), a = inAsk(s, w);
        if (!k && !a) continue;
        hits++; if (!WEAK.has(w)) strong++;
        score += (WEAK.has(w) ? .3 : CONTEXT.has(w) ? .4 : 1) * ((k ? 1 : .6) + (k && a ? .4 : 0) + 2 / spread.get(w));
      }
      // How much of the answer's own question was asked, in the language that fits better.
      const asked = Math.max(...s.asks.map((l) => l.filter((k) => qs.some((w) => alike(k, w))).length / l.length));
      score += 1.5 * asked;
      return { t: s.t, score, strong: strong || (asked === 1 && s.asks.some((l) => l.length > 1)), share: hits / Math.max(1, qs.filter((w) => inKey(s, w) || inAsk(s, w) || !(WEAK.has(w) || /^[\d.,]+$/.test(w))).length) };
    }).filter((s) => s.strong && s.share >= .5 && (s.strong === true || s.strong > unknown)).sort((a, b) => b.score - a.score);
    // Better no answer than the wrong one.
    if (!scored.length || scored[0].score < 1.6 || (scored[1] && scored[0].score - scored[1].score < .05)) return null;
    return scored[0].t;
  }

  /* ---------- your own numbers ---------- */
  function own(q) {
    const f = app().facts && app().facts();
    if (!f) return null;
    const s = ` ${norm(q)} `, my = /\b(i|my|me|ich|mein|meine|meinen|mir|wir)\b/.test(s), rule = /\b(may|allowed|darf|durfen|limit|grenze|minijob|sick|krank|law|legal|gesetz|must|muss|minimum|mindest|holiday|feiertag|urlaub)\b/.test(s);
    if (rule) return null;
    if (/\b(next|nachste|nachster|when|wann)\b/.test(s) && /\b(pay ?day|paid|zahltag|lohn|gehalt|money|geld|pay)\b/.test(s)) {
      if (!f.next) return de ? "Es steht noch kein Zahltag an. Tragen Sie eine Schicht ein, dann rechne ich ihn aus." : "No payday is coming up yet. Log a shift and I'll work it out.";
      const n = f.next;
      return de ? `Am ${n.day} kommen voraussichtlich ${n.amount} ${n.net ? "netto" : "brutto"} von ${n.jobs.join(" und ")}. Das ist der bisherige Stand und wächst mit weiteren Schichten.`
        : `On ${n.day} you can expect about ${n.amount} ${n.net ? "after" : "before"} tax from ${n.jobs.join(" and ")}. That's as things stand now and grows with more shifts.`;
    }
    if (!my) return null;
    if (/\b(earn|earned|made|verdient|verdiene|income|einkommen)\b/.test(s)) return de ? `Im ${f.month} haben Sie bisher ${f.earned} brutto verdient, in ${f.hours} Stunden und ${f.shifts} Schichten.` : `In ${f.month} you've earned ${f.earned} before tax so far, in ${f.hours} hours and ${f.shifts} shifts.`;
    if (/\b(hours|stunden|worked|gearbeitet)\b/.test(s)) return /\b(week|woche)\b/.test(s)
      ? (de ? `Diese Woche haben Sie bisher ${f.weekHours} Stunden gearbeitet, alle Jobs zusammen.` : `This week you've worked ${f.weekHours} hours so far, all jobs together.`)
      : (de ? `Im ${f.month} haben Sie bisher ${f.hours} Stunden gearbeitet, diese Woche ${f.weekHours}.` : `In ${f.month} you've worked ${f.hours} hours so far, ${f.weekHours} of them this week.`);
    return null;
  }

  /* ---------- the conversation ---------- */
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const talk = []; // question and answer texts for follow-up questions to the AI; in memory only
  let owner = "", busy = false, abort = null;
  const down = () => { log.scrollTo({ top: log.scrollHeight, behavior: calm() ? "auto" : "smooth" }); };
  function bubble(who, text) {
    const li = el("li", "msg " + who);
    li.append(el("span", "sr-only", who === "you" ? T.you : T.me));
    const p = el("div", "msg-text"); if (text) p.textContent = text;
    li.append(p); log.append(li);
    if (!calm() && li.animate) li.animate([{ opacity: 0, transform: `translate(${who === "you" ? 16 : -16}px, 10px) scale(.97)` }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.22,1,.36,1)" });
    down();
    return li;
  }
  function badge(li, kind, text) { const b = el("p", "msg-badge " + kind); b.append(el("i"), el("span", "", text)); li.append(b); }
  function sources(li, list) {
    const p = el("p", "msg-src"); p.append(`${list.length > 1 ? T.sources : T.source}: `);
    list.forEach((s, i) => p.append(link(s.name, s.url), i < list.length - 1 ? ", " : ""));
    li.append(p);
  }
  const canAsk = () => !!cfg.assistantUrl && !!(app().signedIn && app().signedIn());

  async function answer(q) {
    if (busy || !q) return;
    busy = true; form.classList.add("busy"); tries.hidden = true;
    bubble("you", q);
    const mine = own(q);
    try {
      if (mine) { const li = bubble("me", mine); li.classList.add("own"); badge(li, "mine", T.mine); return; } // not added to talk: your numbers never reach the AI
      try { await load(); } catch { if (!canAsk()) { bubble("me", T.offline); return; } }
      const t = book && find(q);
      if (t) {
        const text = fill(t[L].a), li = bubble("me", text), same = norm(q).trim() === norm(t[L].q).trim(), stale = t.reviewBy < today();
        if (!same) $(".msg-text", li).prepend(el("b", "msg-topic", t[L].q)); // so it's clear which question this answers
        badge(li, stale ? "warn" : "ok", `${stale ? T.stale : T.checked} ${date(t.checked)}`);
        sources(li, t.sources);
        talk.push({ role: "user", content: q }, { role: "assistant", content: text });
        if (canAsk()) offer(li, q);
        return;
      }
      if (canAsk()) { if (app().store.get("punchcard.aiConsent")) await ai(q); else consent(q); return; }
      const li = bubble("me", T.none), ul = el("ul", "msg-links");
      OFFICES.forEach(([n, u]) => { const i = el("li"); i.append(link(n, u)); ul.append(i); });
      li.append(ul);
    } finally { busy = false; form.classList.remove("busy"); down(); }
  }
  function offer(li, q) {
    const b = el("button", "link", T.askWeb); b.type = "button";
    b.addEventListener("click", async () => { if (busy) return; b.remove(); if (!app().store.get("punchcard.aiConsent")) { consent(q); return; } busy = true; form.classList.add("busy"); try { await ai(q); } finally { busy = false; form.classList.remove("busy"); } });
    li.append(b);
  }
  function consent(q) {
    const li = bubble("me", T.consent + " "), a = el("a", "", T.privacy); a.href = "legal.html#datenschutz"; $(".msg-text", li).append(a);
    const b = el("button", "btn small primary", T.agree); b.type = "button";
    b.addEventListener("click", async () => { if (busy) return; app().store.set("punchcard.aiConsent", today()); b.remove(); busy = true; form.classList.add("busy"); try { await ai(q); } finally { busy = false; form.classList.remove("busy"); } });
    li.append(b); down();
  }
  async function ai(q) {
    const li = bubble("me", ""), out = $(".msg-text", li), wait = el("span", "msg-wait", T.thinking);
    out.append(wait);
    let text = "", src = [], end = null;
    abort = new AbortController();
    const timer = setTimeout(() => abort && abort.abort(), 120000);
    try {
      const token = await app().token();
      const res = await fetch(cfg.assistantUrl, { method: "POST", signal: abort.signal, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, apikey: cfg.supabaseAnonKey },
        body: JSON.stringify({ lang: L, messages: [...talk.slice(-8), { role: "user", content: q }] }) });
      if (!res.ok) { const e = await res.json().catch(() => ({})); out.textContent = e.error === "user_limit" ? T.limit : e.error === "day_limit" ? T.busy : T.fail; return; }
      const read = res.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await read.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop();
        for (const line of lines) {
          if (!line) continue;
          const m = JSON.parse(line);
          if (m.t) { wait.remove(); text += m.t; out.append(m.t); down(); }
          else if (m.search) wait.textContent = T.searching;
          else if (m.end) { end = m.end; src = m.sources || []; }
        }
      }
    } catch { /* handled below: no end mark means the answer isn't whole */ } finally { clearTimeout(timer); abort = null; wait.remove(); }
    if (out.textContent && !text) return; // a message was already shown
    if (end === "refused") { out.textContent = T.refused; return; }
    if (!text) { out.textContent = T.fail; return; }
    if (end !== "ok") badge(li, "warn", T.cut);
    else badge(li, src.length ? "ai" : "warn", src.length ? T.ai : T.aiNo);
    if (src.length) sources(li, src);
    if (end === "ok") talk.push({ role: "user", content: q }, { role: "assistant", content: text });
    down();
  }

  /* ---------- opening it ---------- */
  function suggest() {
    const facts = app().facts && app().facts();
    const list = facts ? (de ? ["Wann ist mein nächster Zahltag?", "Wie viele Stunden habe ich diese Woche gearbeitet?"] : ["When is my next payday?", "How many hours have I worked this week?"]) : [];
    if (book) ["reform-2027", "breaks", "student-20h", "sick", "minijob-limit"].forEach((k) => { const t = book.topics.find((x) => x.id === k); if (t && list.length < 5) list.push(t[L].q); });
    tries.textContent = "";
    tries.append(el("p", "", T.tries));
    list.forEach((q) => { const b = el("button", "chip", q); b.type = "button"; b.addEventListener("click", () => answer(q)); tries.append(b); });
    tries.hidden = log.children.length > 0;
  }
  function open() {
    const who = (app().user && app().user()) || "";
    if (who !== owner) { owner = who; log.textContent = ""; talk.length = 0; } // never show one person's questions to the next
    if (!dialog.open) dialog.showModal();
    suggest(); load().then(suggest).catch(() => {});
    setTimeout(() => box.focus(), 60);
  }
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-ask]"); if (!b) return; open(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); const q = box.value.trim(); if (!q || busy) return; box.value = ""; answer(q); });
  $("#askClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (abort) abort.abort(); });

  // The front page shows the current figures from the same files the app calculates with.
  window.PaydialRules = { load, eur, pct };
})();
