/* Verdiento, project website. © 2026 Uttam Muthukrishnan. All rights reserved.
   The floating chat. It answers from written texts (chat-answers.js) and the app's checked rules (api/v1/rules/de.json),
   works out net pay with the app's own calculator, and leads people to the right part of the page.
   Up to here nothing typed leaves the browser. Only when there is no written answer, or the visitor wants more, and only
   after they agree, can an AI on the server answer (docs/WEBSITE-CHAT.md). It is switched on in index.html (data-ai).
   Personal details are taken out first (api/v1/privacy.js), the visitor sees exactly what is sent, and can withdraw. */
(function () {
  "use strict";
  const me = document.currentScript, aiUrl = () => me.dataset.ai; // empty: written answers only
  const $ = (s, el = document) => el.querySelector(s), de = document.documentElement.lang === "de", L = de ? "de" : "en", t = (g, e) => (de ? g : e), locale = de ? "de-DE" : "en-GB";
  const { norm, find, fill, eur } = window.PaydialAnswers(locale), site = window.VerdientoSite, P = window.VerdientoPrivacy, base = "../../api/v1/";
  const calm = () => document.body.classList.contains("still") || matchMedia("(prefers-reduced-motion: reduce)").matches, small = () => innerWidth < 760;
  function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(Boolean)); return e; }
  const button = (cls, text, run) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", run); return b; };
  const icon = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s; };

  /* ---------- the parts ---------- */
  const log = el("ol", "chat-log"), chips = el("div", "chat-chips"), box = el("input"), send = el("button", "chat-send", icon("M12 19V5M6 11l6-6 6 6"));
  const form = el("form", "chat-form", box, send), title = el("b", "", t("Fragen Sie Verdiento", "Ask Verdiento")), shut = button("chat-x", "", () => close(true)); title.id = "chatTitle";
  shut.append(icon("M6 6l12 12M18 6L6 18")); shut.setAttribute("aria-label", t("Chat schließen", "Close chat"));
  box.maxLength = 300; box.autocomplete = "off"; box.enterKeyHint = "send"; box.placeholder = t("Frage eingeben", "Type a question"); box.setAttribute("aria-label", t("Ihre Frage", "Your question"));
  send.type = "submit"; send.setAttribute("aria-label", t("Senden", "Send")); log.setAttribute("role", "log"); log.setAttribute("aria-live", "polite"); log.tabIndex = 0; log.setAttribute("aria-labelledby", "chatTitle");
  const privacy = () => { const a = el("a", "", t("Datenschutz", "Privacy")); a.href = de ? "../../legal.html#datenschutz" : "../../legal.html#english"; a.target = "_blank"; a.rel = "noopener"; return a; };
  const wipe = button("", t("Verlauf löschen", "Clear chat"), () => { halt(); log.textContent = ""; talk.length = 0; open(); }), stopAI = button("", t("KI-Einwilligung widerrufen", "Withdraw AI consent"), () => { halt(); agreed = false; talk.length = 0;
    say("me", t("Ihre Einwilligung ist widerrufen. An die KI wird nichts mehr gesendet, bis Sie wieder zustimmen. Was schon gesendet wurde, löscht Anthropic nach spätestens 30 Tagen.", "Your consent is withdrawn. Nothing more goes to the AI until you agree again. What was already sent is deleted by Anthropic after 30 days at the latest.")); starters(); tools(); });
  const foot = el("p", "chat-foot", privacy(), stopAI, wipe), tools = () => { stopAI.hidden = !agreed; }; stopAI.hidden = true;
  const panel = el("section", "chat", el("header", "", el("div", "", title, el("span", "", t("Automatischer Assistent, kein Mensch", "Automatic assistant, not a person"))), shut), log, chips, form, foot);
  panel.id = "chat"; panel.tabIndex = -1; panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-labelledby", "chatTitle");
  const fab = button("chat-fab", "", () => (panel.hidden ? open() : close(true)));
  fab.append(icon("M4 5h16v11.5H11L6.5 20v-3.5H4zM8 9.3h8M8 12.6h5"), el("span", "", t("Fragen?", "Questions?"))); fab.setAttribute("aria-expanded", "false"); fab.setAttribute("aria-controls", "chat"); fab.setAttribute("aria-label", t("Fragen? Chat öffnen", "Questions? Open chat"));
  document.body.append(panel, fab);

  /* ---------- what it knows ---------- */
  let book = null, loading = null;
  const json = async (p) => { const r = await fetch(base + p, { cache: "no-cache" }); if (!r.ok) throw new Error(p); return r.json(); };
  const load = () => loading || (loading = (async () => {
    const [rules, index] = await Promise.all([json("rules/de.json"), json("index.json")]), years = index.countries.DE.years, y = new Date().getFullYear(), has = Object.keys(years).map(Number).sort((a, b) => a - b), now = has.filter((n) => n <= y).pop() || has[0];
    const [a, b] = await Promise.all([now, now + 1].map((n) => (years[n] ? json(years[n]) : null)));
    book = { topics: rules.topics, now: a, next: b };
  })().catch(() => { loading = null; })); // the answers about the project still work
  const topics = () => [...site, ...(book ? book.topics : [])], byId = (id) => topics().find((x) => x.id === id);

  /* ---------- the conversation ---------- */
  function say(who, text, ...more) {
    const li = el("li", who, el("span", "sr", who === "you" ? t("Sie: ", "You: ") : "Verdiento: "), el("div", "chat-text", text), ...more); log.append(li);
    if (!calm() && li.animate) li.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
    // Once the suggestions below have their place: a long answer is read from its beginning, a short one stands at the end.
    requestAnimationFrame(() => log.scrollTo({ top: who === "you" ? log.scrollHeight : li.offsetTop - 14, behavior: calm() ? "auto" : "smooth" }));
    return li;
  }
  const offer = (list) => chips.replaceChildren(...list.filter(Boolean).slice(0, 4).map(([text, run]) => button("", text, run || (() => ask(text)))));
  const suggest = (ids) => offer(ids.map(byId).filter(Boolean).map((x) => [x[L].q]));
  const TOUR = [t("Zeig mir die Seite", "Show me around"), () => tour(0)];
  const starters = () => offer([TOUR, ...["what", "free", "data"].map((id) => [byId(id)[L].q])]);

  function go(id) {
    const s = document.getElementById(id); if (!s) return;
    if (small()) close(false);
    s.scrollIntoView({ behavior: calm() ? "instant" : "smooth" });
  }
  const show = (id) => button("chat-go", t("Auf der Seite zeigen", "Show me on the page"), () => go(id));
  function demo() { const a = el("a", "chat-go", t("Demo öffnen", "Open the demo")); a.href = "../../?demo"; return a; }

  const STOPS = [
    ["inside", "Hier sehen Sie, was die App im Blick behält: Grenzen, Zahltage und Stundenzettel.", "Here's what the app keeps an eye on: limits, paydays and timesheets."],
    ["product", "Das ist die echte App mit erfundenen Daten. Sie können sie direkt im Handy antippen.", "This is the real app with made-up data. You can tap it right inside the phone."],
    ["month", "Tippen Sie auf Tage im Ring und sehen Sie, was am Monatsende ankommt.", "Tap days on the ring and see what arrives at the end of the month."],
    ["bill", "Für selbstständige Arbeit werden aus Schichten Rechnungen.", "For self-employed work, shifts turn into invoices."],
    ["trust", "So wird mit Lohndaten umgegangen: Was sensibel ist, bleibt auf dem Gerät.", "How pay data is handled: the sensitive parts stay on the device."],
    ["try", "Zum Schluss: Demo öffnen oder Kontakt aufnehmen.", "Last stop: open the demo or get in touch."],
  ];
  function tour(k) {
    const [id, g, e] = STOPS[k], s = document.getElementById(id), last = k === STOPS.length - 1;
    say("me", t(g, e), el("small", "", t(`Station ${k + 1} von ${STOPS.length}`, `Stop ${k + 1} of ${STOPS.length}`)));
    s.scrollIntoView({ behavior: calm() ? "instant" : "smooth" }); panel.classList.add("low"); // on phones the chat makes room for what it shows
    offer(last ? [[byId("start")[L].q], [byId("contact")[L].q]] : [[t("Weiter", "Next"), () => tour(k + 1)], [t("Rundgang beenden", "End the tour"), () => { panel.classList.remove("low"); starters(); }]]);
  }

  // "1.200 €", "1,200", "1200.50": an amount, with either way of writing it. Years don't count.
  function amount(q) {
    for (const m of q.match(/\d[\d.,]*/g) || []) {
      const s = m.replace(/[.,]+$/, "").replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", "."), n = Number(s);
      if (n >= 50 && n <= 20000 && !/^20[2-4]\d$/.test(m)) return n;
    }
    return 0;
  }
  function net(q) {
    const s = norm(q), g = amount(q);
    if (!/\b(gross|brutto|net|netto|left|keep|bleibt|bleiben|ubrig|after tax|nach steuern|take ?home|calculate|berechne|berechnen|ausgezahlt)\b/.test(s)) return false;
    if (!g) {
      if (/\b(calculate|berechne|berechnen|net|netto|brutto|gross)\b/.test(s) && !find(q, topics())) { say("me", t("Gern. Schreiben Sie mir den Bruttobetrag im Monat, zum Beispiel „1.200 € brutto“.", "Happy to. Tell me the monthly gross, for example “€1,200 gross”.")); offer([[t("1.200 € brutto", "€1,200 gross")], [t("550 € brutto im Minijob", "€550 gross in a minijob")]]); return true; }
      return false;
    }
    if (!book || !window.GermanPayroll) return false;
    const student = /\b(werkstudent\w*|working student|student\w*)\b/.test(s), mini = /\bmini ?jobs?\b/.test(s), second = /\b(second|zweit\w*|nebenjob)\b/.test(s), limit = book.now.minijob.limitMonthly;
    const rows = [["minijob", 1, "Minijob", "Minijob"], ["student", 1, "Werkstudent", "Working student"], ["employee", 1, "Hauptjob, Klasse I", "Main job, class I"], ["employee", 6, "Zweitjob, Klasse VI", "Second job, class VI"]]
      .filter(([k, c]) => (k !== "minijob" || g <= limit) && (mini ? k === "minijob" : student ? k === "student" : second ? c === 6 : true));
    if (!rows.length) { say("me", t(`${eur(g)} liegen über der Minijob-Grenze von ${eur(limit)} im Monat. Darüber gelten andere Regeln.`, `${eur(g)} is over the minijob limit of ${eur(limit)} a month. Other rules apply above it.`)); suggest(["minijob-over", "midijob"]); return true; }
    const dl = el("dl"); rows.forEach(([category, taxClass, a, b]) => { const r = GermanPayroll.calculate({ state: "BE", age: 25, children: 0, gross: g, category, taxClass }, book.now); dl.append(el("dt", "", t(a, b)), el("dd", "", eur(Math.round(r.monthly.net)))); });
    const range = $("#gRange"), fits = g >= Number(range.min) && g <= Number(range.max) && !mini;
    say("me", t(`Von ${eur(g)} brutto im Monat bleiben ungefähr:`, `Of ${eur(g)} gross a month, about this much is left:`), dl, el("small", "", t(`Regeln für ${book.now.year}, Alter 25, ohne Kinder, Berlin, ohne Kirchensteuer. Eine Schätzung.`, `Rules for ${book.now.year}, age 25, no children, Berlin, no church tax. An estimate.`)),
      fits && button("chat-go", t("Auf der Seite zeigen", "Show me on the page"), () => { range.value = g; range.dispatchEvent(new Event("input")); go("problem"); }));
    suggest(["deductions", "exact", "start"]);
    return true;
  }
  // Things people say that aren't questions about the subject.
  function small_talk(q) {
    const s = norm(q).trim().replace(/\s+/g, " ");
    if (/^(hi|hello|hey|hallo|moin|servus|guten (tag|morgen|abend)|good (morning|afternoon|evening))( there| zusammen)?$/.test(s)) { say("me", t("Hallo! Fragen Sie mich zur App oder zu Lohn und Arbeitszeit in Deutschland. Ich kann Ihnen auch die Seite zeigen.", "Hello! Ask me about the app, or about pay and working hours in Germany. I can also show you around.")); starters(); return true; }
    if (/^(thanks|thank you|thx|danke|vielen dank|danke schon|super|ok|okay|great|perfect|perfekt)( very much| a lot| sehr)?$/.test(s)) { say("me", t("Gern. Haben Sie noch eine Frage?", "You're welcome. Anything else?")); starters(); return true; }
    if (/^(bye|goodbye|tschuss|auf wiedersehen)$/.test(s)) { say("me", t("Auf Wiedersehen!", "Goodbye!")); starters(); return true; }
    if (/\b(are you|bist du|sind sie)\b.*\b(ai|ki|bot|robot|human|real|mensch|echt|person|chatgpt|computer)\b/.test(s)) { say("me", t("Ich bin ein automatischer Assistent, kein Mensch. Ich antworte mit Texten, die vorher geschrieben und geprüft wurden, und rechne mit dem Lohnrechner der App. ", "I'm an automatic assistant, not a person. I answer with texts that were written and checked beforehand, and I calculate with the app's own pay calculator. ")
      + (aiUrl() ? t("Fehlt eine solche Antwort, kann eine KI antworten, aber nur, wenn Sie zustimmen. Vorher verlässt nichts, was Sie schreiben, Ihren Browser.", "If there's no such answer, an AI can reply, but only if you agree. Until then nothing you write leaves your browser.") : t("Was Sie hier schreiben, verlässt Ihren Browser nicht.", "What you write here doesn't leave your browser."))); suggest(["contact", "data"]); return true; }
    if (/\b(tour|show me around|guide me|rundgang|zeig mir die seite|fuhr mich|herumfuhren)\b/.test(s)) { tour(0); return true; }
    if (/^(what is verdiento|was ist verdiento|what is this|was ist das|what does (it|verdiento) do|help|hilfe|what can you do|was kannst du|was konnen sie)$/.test(s)) { reply(byId("what")); return true; }
    return false;
  }
  /** Someone in distress gets people to talk to. The message stays in the browser. */
  function care(q) {
    const text = P.care(q, L); if (!text) return false;
    const a = el("a", "", "TelefonSeelsorge"); a.href = "https://www.telefonseelsorge.de/"; a.target = "_blank"; a.rel = "noopener noreferrer"; say("me", text, el("small", "", a)); return true;
  }
  function reply(x, q) {
    const own = site.includes(x), stale = !own && x.reviewBy < new Date().toISOString().slice(0, 10), text = own ? x[L].a : fill(x[L].a, book.now, book.next), li = say("me", text);
    if (q && norm(q).trim() !== norm(x[L].q).trim()) $(".chat-text", li).prepend(el("b", "", x[L].q)); // so it's clear which question this answers
    if (!own) {
      const on = new Date(x.checked + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }), src = el("small", "", stale ? t(`Prüfung fällig, zuletzt geprüft am ${on}. `, `Due for a review, last checked on ${on}. `) : t(`Geprüft am ${on}. `, `Checked on ${on}. `));
      x.sources.forEach((s, i) => { const a = el("a", "", s.name); a.href = s.url; a.target = "_blank"; a.rel = "noopener noreferrer"; src.append(i ? ", " : t("Quelle: ", "Source: "), a); }); li.append(src);
    } else if (x.demo) li.append(demo()); else if (x.go) li.append(show(x.go));
    suggest(own ? x.next : ["second-job", "breaks", "start"].filter((id) => id !== x.id));
    if (!q) return;
    remember(q, text);
    if (aiUrl()) chips.append(button("ai", t("Die KI dazu fragen", "Ask the AI about this"), () => run(() => wantAI(q, true))));
  }

  /* ---------- the AI, only after a yes ---------- */
  const talk = []; let agreed = false, live = null; // only until the page is left
  function halt() { if (live) { live.abort("visitor"); live = null; } }
  const remember = (q, a) => { talk.push({ role: "user", content: P.clean(q, L).text }, { role: "assistant", content: a.slice(0, 1400) }); };
  const contact = () => button("chat-go", t("Zum Kontakt", "Go to contact"), () => go("try"));
  function wantAI(q, more) {
    const c = P.clean(q, L);
    if (agreed && !c.found.length) return askAI(c.text);
    const li = say("me", [
      !more && !agreed && t("Dazu habe ich keine geprüfte Antwort, aber eine KI kann es versuchen.", "I don't have a checked answer to that, but an AI can try."),
      c.found.length && t(`Ich habe ${P.list(c.found, L)} entfernt, damit nichts Persönliches an die KI geht.`, `I've taken out ${P.list(c.found, L)}, so nothing personal goes to the AI.`),
      !agreed && t("Mit Ihrer Zustimmung gehen die Frage und die letzten Fragen und Antworten über unseren Server an Anthropic in den USA (dort bis zu 30 Tage gespeichert). Unten jederzeit widerrufbar.", "If you agree, the question and the last questions and answers go through our server to Anthropic in the USA (kept there for up to 30 days). You can withdraw below at any time."),
    ].filter(Boolean).join(" "), !agreed && el("small", "", privacy()));
    $(".chat-text", li).append(el("span", "chat-goes", t("Ihre Frage, genau wie sie gesendet wird. Bitte prüfen:", "Your question, exactly as it will be sent. Please check it:")), el("q", "", c.text));
    offer([[agreed ? t("So senden", "Send it like this") : t("Ja, KI fragen", "Yes, ask the AI"), () => run(() => { agreed = true; tools(); return askAI(c.text); })], [t("Nein, nicht senden", "No, don't send"), () => { say("me", t("In Ordnung, es wurde nichts gesendet.", "All right, nothing was sent."), contact()); starters(); }]]);
  }
  async function askAI(q) {
    chips.replaceChildren();
    const li = say("me", ""), out = $(".chat-text", li), wait = el("span", "chat-wait", t("Die KI denkt nach", "The AI is thinking")), stop = live = new AbortController(), timer = setTimeout(() => stop.abort(), 120000);
    li.setAttribute("aria-busy", "true"); out.append(wait);
    const follow = () => { if (log.scrollHeight - log.scrollTop - log.clientHeight < 140) log.scrollTop = Math.min(log.scrollHeight, li.offsetTop - 14); };
    let text = "", src = [], end = "", error = "";
    try {
      const res = await fetch(aiUrl(), { method: "POST", signal: stop.signal, credentials: "omit", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: L, messages: [...talk.slice(-6), { role: "user", content: q }] }) });
      if (!res.ok) error = (await res.json().catch(() => ({}))).error || "unavailable";
      else {
        const read = res.body.getReader(), dec = new TextDecoder(); let buf = "";
        for (;;) {
          const { done, value } = await read.read(); if (done) break;
          buf += dec.decode(value, { stream: true }); const lines = buf.split("\n"); buf = lines.pop();
          for (const line of lines.filter(Boolean)) {
            const m = JSON.parse(line);
            if (m.t) { text += m.t; out.textContent = text.replace(/\*\*/g, ""); follow(); }
            else if (m.search && !text) wait.textContent = t("Die KI sucht auf amtlichen Websites", "The AI is searching official websites");
            else if (m.end) { end = m.end; src = (m.sources || []).filter((s) => /^https:\/\//.test(s.url)); }
          }
        }
      }
    } catch { /* no end mark: the answer isn't whole */ } finally { clearTimeout(timer); wait.remove(); li.removeAttribute("aria-busy"); }
    if (live === stop) live = null;
    if (stop.signal.reason === "visitor") { li.remove(); return; }
    if (!text.trim() || end === "refused") {
      out.textContent = error === "visitor_limit" ? t("Für heute haben Sie alle KI-Fragen genutzt. Geprüfte Antworten gibt es weiterhin.", "You've used all your AI questions for today. The checked answers still work.")
        : /_limit$/.test(error) ? t("Die KI hat ihr Limit an Antworten erreicht. Geprüfte Antworten gibt es weiterhin.", "The AI has reached its limit of answers. The checked answers still work.")
        : end === "refused" ? t("Diese Frage beantwortet die KI nicht.", "The AI won't answer that question.")
        : t("Die KI ist gerade nicht erreichbar. Versuchen Sie es später noch einmal, oder schreiben Sie uns.", "The AI can't be reached right now. Try again later, or write to us.");
      li.append(contact()); chips.replaceChildren(); requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; }); return;
    }
    const note = el("small", "ai-note", end !== "ok" ? t("KI-Antwort, unvollständig. Bitte nicht darauf verlassen.", "AI answer, cut short. Please don't rely on it.") : src.length ? t("KI-Antwort, kann Fehler enthalten. Quelle: ", "AI answer, can contain mistakes. Source: ") : t("KI-Antwort ohne amtliche Quelle, kann Fehler enthalten.", "AI answer without an official source, can contain mistakes."));
    if (end === "ok") { src.forEach((s, i) => { const a = el("a", "", s.name || new URL(s.url).hostname); a.href = s.url; a.target = "_blank"; a.rel = "noopener noreferrer"; note.append(i ? ", " : "", a); }); remember(q, text); }
    li.append(note); suggest(["start", "contact"]);
    requestAnimationFrame(() => log.scrollTo({ top: li.offsetTop - 14, behavior: calm() ? "auto" : "smooth" })); // read from its beginning
  }
  let busy = false;
  const run = async (f) => { if (busy) return; busy = true; panel.classList.remove("low"); form.classList.add("busy"); try { await f(); } finally { busy = false; form.classList.remove("busy"); } };
  const ask = (q) => run(async () => {
    say("you", q); chips.replaceChildren(); if (care(q)) return; await load();
    if (small_talk(q) || net(q)) return;
    const x = find(q, topics());
    if (x) { reply(x, q); return; }
    if (aiUrl()) { await wantAI(q); return; }
    say("me", t("Dazu habe ich keine geprüfte Antwort, und raten möchte ich nicht. Vielleicht hilft eine dieser Fragen, oder Sie schreiben uns direkt.", "I don't have a checked answer to that, and I'd rather not guess. Maybe one of these helps, or write to us directly."), contact());
    starters();
  });
  form.addEventListener("submit", (e) => { e.preventDefault(); const q = box.value.trim(); if (!q || busy) return; box.value = ""; ask(q); });

  /* ---------- opening and closing ---------- */
  function open() {
    panel.hidden = false; panel.classList.remove("low"); fab.setAttribute("aria-expanded", "true"); document.body.classList.add("chatting"); load();
    if (!log.children.length) { say("me", t("Hallo! Ich beantworte Fragen zu Verdiento und zu Lohn und Arbeitszeit in Deutschland. Ich rechne auch: Schreiben Sie zum Beispiel „1.200 € brutto“.", "Hello! I answer questions about Verdiento, and about pay and working hours in Germany. I can calculate too: try “€1,200 gross”.")); starters(); }
    if (matchMedia("(hover: hover)").matches) box.focus({ preventScroll: true }); else panel.focus({ preventScroll: true }); // on a phone the keyboard would cover half the chat
  }
  function close(back) { panel.hidden = true; fab.setAttribute("aria-expanded", "false"); document.body.classList.remove("chatting"); if (back) fab.focus({ preventScroll: true }); }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden && !document.body.classList.contains("present")) close(true); });
})();
