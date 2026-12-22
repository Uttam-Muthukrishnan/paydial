// Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
// Gives the website chat's AI the page's own English text and the chat's written answers, so it knows what the page says
// and nothing else about the project. Run it after changing either: node scripts/build-facts.mjs, then deploy "site-chat".
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (f) => new URL("../" + f, import.meta.url), read = (f) => readFileSync(at(f), "utf8").replace(/\r\n/g, "\n");

// The filter for personal details must be the same in the browser and on the server.
export const FILTER = ["api/v1/privacy.js", "supabase/functions/ask/privacy.js"];

export function build() {
  let html = read("verdiento/about/index.html"); html = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
  const plans = ["Paid plan", "Employers", "Banks"], seen = {}; // says which plan each list belongs to
  const page = html
    .replace(/<!--[\s\S]*?-->|<(svg|script|iframe|table)\b[\s\S]*?<\/\1>|<div class="fuse"[\s\S]*?<\/div>|<a [^>]*href="mailto:[^>]*>[^<]*@[^<]*<\/a>/g, " ") // email addresses stay on the page
    .replace(/<h[1-4][^>]*>/g, "\n# ").replace(/<\/(h[1-4]|p|li|dt|dd|summary|button|figcaption)>/g, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&[lg]t;/g, "")
    .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => /[a-z]{2}/i.test(l))
    .map((l) => (/^# (Already there|Still needed)$/.test(l) ? `# ${plans[(seen[l] = (seen[l] || 0) + 1) - 1]}: ${l.slice(2).toLowerCase()}` : l)).join("\n");
  const w = {}; new Function("window", read("verdiento/about/chat-answers.js"))(w);
  const answers = w.VerdientoSite.map((x) => `- ${x.en.q} ${x.en.a}`).join("\n");
  if (/@/.test(page + answers)) throw new Error("an email address would be sent along");
  return `// Made by scripts/build-facts.mjs from the website. Don't edit by hand.\nexport const PAGE = ${JSON.stringify(page)};\nexport const ANSWERS = ${JSON.stringify(answers)};\n`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(at("supabase/functions/site-chat/facts.mjs"), build()); writeFileSync(at(FILTER[1]), read(FILTER[0])); console.log("The AI's facts about the website are up to date."); }
