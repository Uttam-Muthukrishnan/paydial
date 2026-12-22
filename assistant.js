/* Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
   The assistant. Three kinds of answer, always labelled:
   1. "From your data": worked out on this device from your own shifts. Never sent anywhere.
   2. "Checked": the answer book (api/v1/rules/de.json). Every answer has its official source and the date it was
      checked; once an answer is past its review date it says so instead of claiming to be current.
   3. "AI": only if the owner has set up the server (config.js, assistantUrl), you're signed in and you've agreed.
      It searches official German websites and must cite them; an answer without an official source is marked.
      Personal details are taken out first (api/v1/privacy.js), you see what is sent, and you can withdraw your yes.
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
    title: "Fragen Sie Verdiento", sub: "Automatischer Assistent für Lohn, Steuern und Arbeitszeit in Deutschland. Kein Mensch.", panel: "Geprüfte Antworten mit Quelle und Datum. Ihre Schichten und Beträge bleiben auf diesem Gerät.", label: "Ihre Frage", ph: "z. B. Wie lang muss meine Pause sein?",
    send: "Senden", close: "Schließen", tries: "Häufig gefragt", mine: "Aus Ihren Daten, nur auf diesem Gerät", checked: "Geprüft am", stale: "Prüfung fällig, bitte Quelle ansehen. Zuletzt geprüft am",
    source: "Quelle", sources: "Quellen", ai: "KI-Antwort mit amtlichen Quellen", aiNo: "KI-Antwort ohne amtliche Quelle. Bitte nicht darauf verlassen.", thinking: "Einen Moment", searching: "Suche auf amtlichen Seiten",
    foot: "Allgemeine Informationen, keine Steuer- oder Rechtsberatung.",
    none: "Dazu habe ich keine geprüfte Antwort, und raten möchte ich nicht. Hier finden Sie verlässliche Auskunft:",
    offline: "Die geprüften Antworten konnten nicht geladen werden. Prüfen Sie Ihre Verbindung.",
    askWeb: "Im Web nachsehen", consent: "Dafür wird Ihre Frage (nicht Ihre Schichten, Ihr Name oder Ihre E-Mail) an Anthropic in den USA gesendet, dort beantwortet und bis zu 30 Tage gespeichert. Sie können das jederzeit unten widerrufen.", agree: "Einverstanden, Frage senden", privacy: "Datenschutz", no: "Nicht senden", notSent: "In Ordnung, es wurde nichts gesendet.", goes: "Ihre Frage, genau wie sie gesendet wird. Bitte prüfen:", tookOut: (x) => `Ich habe ${x} entfernt, damit nichts Persönliches an die KI geht.`, sendThis: "So senden",
    clear: "Verlauf löschen", withdraw: "KI-Einwilligung widerrufen", withdrawn: "Ihre Einwilligung ist widerrufen. An die KI wird nichts mehr gesendet, bis Sie wieder zustimmen. Was schon gesendet wurde, löscht Anthropic nach spätestens 30 Tagen.",
    limit: "Sie haben heute alle KI-Fragen verbraucht. Die geprüften Antworten funktionieren weiter.", busy: "Die KI-Fragen für heute sind aufgebraucht. Die geprüften Antworten funktionieren weiter.",
    fail: "Die KI ist gerade nicht erreichbar. Versuchen Sie es später noch einmal.", refused: "Diese Frage kann ich nicht beantworten. Fragen Sie mich zu Lohn, Steuern oder Arbeitszeit.", cut: "Die Antwort wurde unterbrochen und ist unvollständig.",
    you: "Sie", me: "Verdiento",
  } : {
    title: "Ask Verdiento", sub: "An automatic assistant for pay, tax and working hours in Germany. Not a person.", panel: "Checked answers with their source and date. Your shifts and amounts stay on this device.", label: "Your question", ph: "e.g. How long must my break be?",
    send: "Send", close: "Close", tries: "Often asked", mine: "From your data, on this device only", checked: "Checked on", stale: "Due for a review, please see the source. Last checked on",
    source: "Source", sources: "Sources", ai: "AI answer with official sources", aiNo: "AI answer without an official source. Please don't rely on it.", thinking: "One moment", searching: "Searching official websites",
    foot: "General information, not tax or legal advice.",
    none: "I don't have a checked answer to that, and I'd rather not guess. These offices can help:",
    offline: "The checked answers couldn't be loaded. Check your connection.",
    askWeb: "Look it up on the web", consent: "For this, your question (not your shifts, name or email) is sent to Anthropic in the USA, answered there and kept for up to 30 days. You can withdraw this below at any time.", agree: "I agree, send my question", privacy: "Privacy", no: "Don't send", notSent: "All right, nothing was sent.", goes: "Your question, exactly as it will be sent. Please check it:", tookOut: (x) => `I've taken out ${x}, so nothing personal goes to the AI.`, sendThis: "Send it like this",
    clear: "Clear chat", withdraw: "Withdraw AI consent", withdrawn: "Your consent is withdrawn. Nothing more goes to the AI until you agree again. What was already sent is deleted by Anthropic after 30 days at the latest.",
    limit: "You've used all of today's AI questions. The checked answers still work.", busy: "Today's AI questions are used up. The checked answers still work.",
    fail: "The AI can't be reached right now. Try again later.", refused: "I can't answer that one. Ask me about pay, tax or working hours.", cut: "The answer was interrupted and is incomplete.",
    you: "You", me: "Verdiento",
  };
  const OFFICES = [["Minijob-Zentrale", "https://www.minijob-zentrale.de/"], ["Deutsche Rentenversicherung", "https://www.deutsche-rentenversicherung.de/"], [de ? "Bundesministerium für Arbeit und Soziales" : "Federal Ministry of Labour", "https://www.bmas.de/"], ["ELSTER", "https://www.elster.de/"]];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const link = (name, url) => { const a = el("a", "", name); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
  const date = (s) => new Date(s + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  $("#askTitle").textContent = T.title; $("#askSub").textContent = T.sub; $("#askFoot").textContent = T.foot + " ";
  const P = window.VerdientoPrivacy, KEY = "punchcard.aiConsent", agreed = () => !!app().store.get(KEY);
  const tool = (text, run) => { const b = el("button", "link", text); b.type = "button"; b.addEventListener("click", run); $("#askFoot").append(b, " "); return b; };
  const clearBtn = tool(T.clear, () => { if (abort) abort.abort(); log.textContent = ""; talk.length = 0; suggest(); tools(); box.focus(); });
  const stopBtn = tool(T.withdraw, () => { if (abort) abort.abort(); app().store.del(KEY); talk.length = 0; tries.hidden = true; bubble("me", T.withdrawn); tools(); box.focus(); });
  const tools = () => { clearBtn.hidden = !log.children.length; stopBtn.hidden = !canAsk() || !agreed(); };
  const form = $("#askForm"), box = form.question, log = $("#askLog"), tries = $("#askTries");
  $("#askLabel").textContent = T.label; box.placeholder = T.ph; $("#askSend").setAttribute("aria-label", T.send); $("#askClose").setAttribute("aria-label", T.close);
  document.querySelectorAll("[data-ask]").forEach((b) => { if (!b.textContent.trim() || b.closest(".dock")) { b.setAttribute("aria-label", T.title); b.title = T.title; } });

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
  // Finding the right answer and filling in the year's figures is shared with the project website.
  const { norm, eur, pct } = window.PaydialAnswers(locale), find = (q) => window.PaydialAnswers(locale).find(q, book.topics), fill = (text) => window.PaydialAnswers(locale).fill(text, book.now, book.next);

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
    const help = P.care(q, L), mine = own(q);
    try {
      if (help) { const li = bubble("me", help); sources(li, [{ name: "TelefonSeelsorge", url: "https://www.telefonseelsorge.de/" }]); return; } // stays here, like everything personal
      if (mine) { const li = bubble("me", mine); li.classList.add("own"); badge(li, "mine", T.mine); return; } // not added to talk: your numbers never reach the AI
      try { await load(); } catch { if (!canAsk()) { bubble("me", T.offline); return; } }
      const t = book && find(q);
      if (t) {
        const text = fill(t[L].a), li = bubble("me", text), same = norm(q).trim() === norm(t[L].q).trim(), stale = t.reviewBy < today();
        if (!same) $(".msg-text", li).prepend(el("b", "msg-topic", t[L].q)); // so it's clear which question this answers
        badge(li, stale ? "warn" : "ok", `${stale ? T.stale : T.checked} ${date(t.checked)}`);
        sources(li, t.sources);
        talk.push({ role: "user", content: P.clean(q, L).text }, { role: "assistant", content: text });
        if (canAsk()) offer(li, q);
        return;
      }
      if (canAsk()) { await toAI(q); return; }
      const li = bubble("me", T.none), ul = el("ul", "msg-links");
      OFFICES.forEach(([n, u]) => { const i = el("li"); i.append(link(n, u)); ul.append(i); });
      li.append(ul);
    } finally { busy = false; form.classList.remove("busy"); tools(); down(); }
  }
  const work = async (f) => { if (busy) return; busy = true; form.classList.add("busy"); try { await f(); } finally { busy = false; form.classList.remove("busy"); tools(); } };
  function offer(li, q) {
    const b = el("button", "link", T.askWeb); b.type = "button";
    b.addEventListener("click", () => work(() => { b.remove(); return toAI(q); }));
    li.append(b);
  }
  // Nothing goes to the AI before a yes, and never with details that could identify you.
  async function toAI(q) {
    const c = P.clean(q, L);
    if (agreed() && !c.found.length) { await ai(c.text); return; }
    const li = bubble("me", [c.found.length && T.tookOut(P.list(c.found, L)), !agreed() && T.consent].filter(Boolean).join(" ") + " "), out = $(".msg-text", li);
    if (!agreed()) { const a = el("a", "", T.privacy); a.href = "legal.html#datenschutz"; out.append(a); }
    out.append(el("span", "msg-goes", T.goes), el("q", "", c.text));
    const row = el("div", "btn-row"), yes = el("button", "btn small primary", agreed() ? T.sendThis : T.agree), no = el("button", "btn small ghost", T.no);
    yes.type = no.type = "button";
    yes.addEventListener("click", () => work(() => { if (!agreed()) app().store.set(KEY, today()); row.remove(); return ai(c.text); }));
    no.addEventListener("click", () => { if (busy) return; row.remove(); bubble("me", T.notSent); });
    row.append(yes, no); li.append(row); down();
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
  // The panel on the overview: three questions to start with.
  function panel() {
    const box = $("#askPanelTries"); if (!box) return;
    $("#askPanelTitle").textContent = T.title; $("#askPanelText").textContent = T.panel;
    const list = [de ? "Wann ist mein nächster Zahltag?" : "When is my next payday?", ...["breaks", "reform-2027"].map((k) => ((book && book.topics.find((x) => x.id === k)) || {})[L]).filter(Boolean).map((x) => x.q)];
    box.replaceChildren(...list.map((q) => { const b = el("button", "", q); b.type = "button"; b.addEventListener("click", () => { open(); if (log.children.length) talk.length = 0; answer(q); }); return b; }));
  }
  panel(); load().then(panel).catch(() => {});
  function open() {
    const who = (app().user && app().user()) || "";
    if (who !== owner) { owner = who; log.textContent = ""; talk.length = 0; } tools(); // never show one person's questions to the next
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
