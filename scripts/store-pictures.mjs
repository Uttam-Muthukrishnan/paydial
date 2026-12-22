// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Photographs the demo (made-up data) and lays it out for the App Store and Google Play, in German and English.
// Run after a change to the look of the app: node scripts/store-pictures.mjs. The result is in resources/store/.
import { mkdirSync, writeFileSync } from "node:fs";
import { start, wait } from "../tests/browser.mjs";
const OUT = "resources/store", b = await start();
const SCREENS = [ // what it shows, the colour behind it, headline and line below in both languages
  ["pay", "black", ["Know what reaches your account", "Your next payday, after tax and insurance"], ["Wissen, was auf dem Konto ankommt", "Ihr nächster Zahltag, nach allen Abzügen"]],
  ["month", "gold", ["The whole month at a glance", "Tap a day to add a shift"], ["Der ganze Monat auf einen Blick", "Tag antippen, Schicht eintragen"]],
  ["paydays", "black", ["Every job has its own payday", "Two jobs, one overview"], ["Jeder Job hat seinen Zahltag", "Zwei Jobs, eine Übersicht"]],
  ["tax", "gold", ["From gross to net", "By the German rules for the year"], ["Vom Brutto zum Netto", "Nach den Regeln des Jahres"]],
  ["ask", "black", ["Answers with official sources", "Ask about breaks, holiday and taxes"], ["Antworten mit amtlicher Quelle", "Fragen zu Pausen, Urlaub und Steuern"]],
];
const DAY = `{const R=Date,d=new R(2026,11,22,14,35).getTime()-R.now();window.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+d)}static now(){return R.now()+d}}}`;
const size = (p, width, height, scale, mobile = true) => p.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
const photo = async (p, quality = 90) => (await p.call("Page.captureScreenshot", { format: "jpeg", quality })).data;

async function screens(lang, width, height, scale) {
  const p = await b.page({ path: "/", query: "?demo", lang, width, height }), out = {};
  await size(p, width, height, scale); await p.call("Page.addScriptToEvaluateOnNewDocument", { source: DAY }); await p.reload();
  await p.until(() => document.querySelector("#app")?.hidden === false, 15000); await p.eval(() => { document.querySelector(".demo-banner").remove(); document.documentElement.style.scrollBehavior = "auto"; }); await wait(3500);
  const to = async (s) => { await p.eval((s) => scrollTo(0, s ? document.querySelector(s).getBoundingClientRect().top + scrollY - 14 : 0), s); await wait(900); };
  await to(""); out.pay = await photo(p); await to("#month"); out.month = await photo(p); await to("#paydays"); out.paydays = await photo(p); await to("");
  await p.eval(() => document.querySelector("#taxBtn").click()); await wait(1200);
  await p.eval(() => { const i = document.querySelector("#taxForm [name=amount]"); i.value = "1600"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(700);
  await p.eval(() => { document.activeElement.blur(); document.querySelector("#taxResult").scrollIntoView({ block: "center", behavior: "instant" }); }); await wait(500); out.tax = await photo(p);
  await p.eval(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await wait(500); await p.eval(() => document.querySelector("[data-ask]").click()); await wait(800);
  await p.eval((q) => { document.querySelector("#askBox").value = q; document.querySelector("#askForm").requestSubmit(); }, lang === "de" ? "Wie lang muss meine Pause sein?" : "How long must my break be?"); await wait(1400);
  await p.eval(() => document.activeElement.blur()); await wait(300); out.ask = await photo(p);
  if (p.errors.length) throw new Error(p.errors.join("\n")); await p.close(); return out;
}
async function layout(lang, pics) {
  const p = await b.page({ path: "/.dev/store.html", lang, width: 1100, height: 1100 }), dir = `${OUT}/${lang}`; mkdirSync(dir, { recursive: true });
  for (const [shop, w, h] of [["app-store", 1320, 2868], ["google-play", 1080, 1920]]) {
    await size(p, w, h, 1, false);
    for (const [i, [key, tone, en, de]] of SCREENS.entries()) {
      await p.eval(async ([w, h, tone, title, line, src]) => {
        const long = h / w > 2, el = (t, css, text = "") => { const e = document.createElement(t); e.style.cssText = css; e.textContent = text; document.body.append(e); return e; };
        await Promise.all([500, 800].map((x) => document.fonts.load(x + " 40px Next"))); document.body.className = tone; document.body.textContent = ""; const r = w * 1.36, ring = el("div", ""); ring.className = "ring";
        el("h1", `font-size:${w * .092}px;padding:${h * (long ? .06 : .045)}px ${w * .08}px 0`, title); const last = el("p", `font-size:${w * .042}px;padding:${w * .025}px ${w * .08}px 0`, line);
        const pw = w * (long ? .8 : .66), top = last.getBoundingClientRect().bottom + h * (long ? .035 : .03), ph = (ring.style.cssText = `width:${r}px;height:${r}px;left:${(w - r) / 2}px;top:${top + h * .03}px`, el("div", `width:${pw}px;top:${top}px;padding:${pw * .025}px;border-radius:${pw * .14}px`)); ph.className = "phone";
        const img = new Image(); img.src = "data:image/jpeg;base64," + src; img.style.borderRadius = pw * .117 + "px"; ph.append(img); await img.decode(); await document.fonts.ready;
      }, [w, h, tone, ...(lang === "de" ? de : en), pics[key]]);
      await wait(120); writeFileSync(`${dir}/${shop}-${i + 1}.jpg`, Buffer.from(await photo(p), "base64"));
    }
  }
  // Google Play's banner, 1024 x 500: nothing important near the edges.
  await size(p, 1024, 500, 1, false);
  await p.eval(async ([title, src]) => {
    document.body.className = "black"; document.body.innerHTML = '<div class="ring" style="width:640px;height:640px;right:-190px;top:-70px"></div><div style="position:absolute;left:72px;top:92px;width:500px"><svg width="104" viewBox="0 18 100 66"><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="26" x2="100" y2="66"><stop stop-color="#C4963A"/><stop offset=".3" stop-color="#E2BB55"/><stop offset=".5" stop-color="#F9EBB5"/><stop offset=".72" stop-color="#E0B751"/><stop offset="1" stop-color="#BC8E30"/></linearGradient><g stroke-width="6" stroke-linejoin="round"><path fill="url(#g)" stroke="url(#g)" d="M4.4 39.4A62 62 0 0 1 26.3 25.7L45.4 78.4A6 6 0 0 0 43.3 79.7Z"/><path fill="url(#g)" stroke="url(#g)" d="M73.7 25.7A62 62 0 0 1 95.6 39.4L56.7 79.7A6 6 0 0 0 54.6 78.4Z"/></g><circle fill="#fff" cx="50" cy="34" r="13"/></svg><h1 style="font-size:76px;margin-top:22px">Verdiento</h1><p style="font-size:29px;margin-top:14px;color:#fff"></p></div><div class="phone" style="left:auto;right:104px;top:64px;transform:none;width:262px;padding:7px;border-radius:38px"></div>';
    document.querySelector("p").textContent = title; const img = new Image(); img.src = "data:image/jpeg;base64," + src; img.style.borderRadius = "31px"; document.querySelector(".phone").append(img); await img.decode(); await document.fonts.ready;
  }, [lang === "de" ? "Wissen, was auf dem Konto ankommt" : "Know what reaches your account", pics.pay]);
  await wait(120); writeFileSync(`${dir}/google-play-banner.jpg`, Buffer.from(await photo(p, 92), "base64")); await p.close();
}
await Promise.all(["en", "de"].map(async (lang) => {
  await layout(lang, await screens(lang, 440, 956, 3));
  const pad = await screens(lang, 1032, 1376, 2); for (const [i, k] of ["pay", "month", "ask"].entries()) writeFileSync(`${OUT}/${lang}/ipad-${i + 1}.jpg`, Buffer.from(pad[k], "base64"));
}));
await b.stop(); console.log("Store pictures are in " + OUT + "."); process.exit(0);
