// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Looks for personal details in a question before it may go to the AI, and takes them out. It runs in the browser, so the
// details never leave the device, and once more on the server (scripts/build-facts.mjs copies it there) in case someone
// goes round the page. It can't recognise everything: people are still asked not to write personal things.
(function () {
  "use strict";
  // Order matters: a bank account number also contains something that looks like a phone number.
  const KINDS = [
    ["email", /[^\s@<>()"“”„]+@[^\s@<>()"“”„]+\.[a-z]{2,}/gi, "an email address", "eine E-Mail-Adresse", "[email]", "[E-Mail]"],
    ["iban", /\b[a-z]{2}\d{2}(?: ?[a-z0-9]{4}){3,7}(?: ?[a-z0-9]{1,3})?\b/gi, "a bank account number", "eine Kontonummer", "[account number]", "[Kontonummer]"],
    ["social", /\b\d{2} ?\d{6} ?[a-z] ?\d{3}\b/gi, "a social insurance number", "eine Sozialversicherungsnummer", "[social insurance number]", "[Versicherungsnummer]"],
    ["card", /\b(?:\d{4}[ -]?){3}\d{1,7}\b/g, "a card number", "eine Kartennummer", "[card number]", "[Kartennummer]"],
    ["taxno", /\b\d{2,3} ?\/ ?\d{3,4} ?\/ ?\d{4,5}\b/g, "a tax number", "eine Steuernummer", "[tax number]", "[Steuernummer]"],
    ["phone", /(?:\+|\b00)\d[\d ()/-]{7,}\d|\b0\d{2,4}[ /-]?\d{3,}(?:[ -]?\d{2,})*\b/g, "a phone number", "eine Telefonnummer", "[phone number]", "[Telefonnummer]"],
    ["taxid", /\b\d{2} ?\d{3} ?\d{3} ?\d{3}\b/g, "a tax number", "eine Steuernummer", "[tax number]", "[Steuernummer]"],
    ["birth", /\b(?:geboren|geb\.|geburtsdatum|geburtstag|born|birthday|date of birth)[^\d\n]{0,14}\d{1,2}[./-] ?\d{1,2}[./-] ?\d{2,4}/gi, "a date of birth", "ein Geburtsdatum", "[date of birth]", "[Geburtsdatum]"],
    ["address", /(?:\p{Lu}[\p{L}.-]*[ -])?\p{L}*(?:[Ss]tra(?:ß|ss)e|[Ss]tr\.|[Ww]eg|[Aa]llee|[Gg]asse|[Pp]latz|[Uu]fer|[Dd]amm) \d{1,4}(?!\d)(?: ?[a-z]\b)?(?! ?(?:km|[Kk]ilomet|[Mm]in|[Mm]eter|[Ss]tunden|[Ss]td|[Uu]hr|[Gg]rad|[Ee]uro|€|%))(?:,? \d{5} \p{Lu}\p{L}+)?|\b\d{1,4}[a-z]? (?:\p{Lu}\p{L}+ ){1,3}(?:Street|Road|Avenue|Lane)\b/gu, "an address", "eine Adresse", "[address]", "[Adresse]",
      /(?:arbeits|studien|ausbildungs|praktikums|kita|schul|heim|dienst|rechts|fahrt)(?:weg|platz) /i], // "Arbeitsweg 30 km" and "Studienplatz 2027" aren't addresses
    ["name", /(\b(?:[Mm]y name is|[Mm]ein [Nn]ame ist|[Ii]ch hei(?:ß|ss)e) )\p{L}[\p{L}-]*(?: \p{Lu}[\p{L}-]+)?/gu, "a name", "einen Namen", "$1[name]", "$1[Name]"],
  ];
  const HARD = /\b(suicid\w*|suizid\w*|selbstmord\w*|kill (?:myself|me)|umbringen|(?:end|take) my (?:own )?life|(?:mir )?das leben nehmen|mein leben beenden|nicht mehr leben|(?:don['’]?t|do not) want to live|want to die|will sterben|sterben will|self[- ]?harm|hurt myself|selbst ?verletz\w*)\b/i;

  /** { text: the question without personal details, found: what was taken out, in words } */
  function clean(text, lang) {
    const de = lang === "de", found = [];
    let out = String(text);
    for (const [, re, en, g, putEn, putDe, not] of KINDS) {
      const next = out.replace(re, (m, first) => (not && not.test(m) ? m : (de ? putDe : putEn).replace("$1", () => first)));
      if (next !== out && !found.includes(de ? g : en)) found.push(de ? g : en);
      out = next;
    }
    return { text: out, found };
  }
  /** Someone in distress gets people to talk to, not an answer about pay, and the message goes nowhere. */
  function care(text, lang) {
    if (!HARD.test(String(text))) return "";
    return lang === "de" ? "Das klingt sehr belastend, und Sie müssen damit nicht allein bleiben. Die TelefonSeelsorge hört zu: anonym, kostenlos und rund um die Uhr, 0800 111 0 111 oder 116 123. In akuter Gefahr wählen Sie bitte 112. Ihre Nachricht wurde nicht weitergegeben."
      : "That sounds very hard, and you don't have to carry it alone. TelefonSeelsorge in Germany listens: anonymously, free of charge and around the clock, 0800 111 0 111 or 116 123. If you're in immediate danger, please call 112. Your message wasn't passed on.";
  }
  const list = (words, lang) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${lang === "de" ? "und" : "and"} ${words[words.length - 1]}`);
  globalThis.VerdientoPrivacy = { clean, care, list };
})();
