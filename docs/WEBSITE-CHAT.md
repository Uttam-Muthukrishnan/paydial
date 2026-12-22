# The chat on the website

The floating chat (`wannetto/about/chat.js`) answers in this order:

| Kind | Where it comes from | Leaves the browser? |
|---|---|---|
| Written answers | `chat-answers.js` (the project) and `api/v1/rules/de.json` (German rules, with source and date) | No |
| Net pay, tour of the page | The app's own calculator and the page itself | No |
| AI answer | Claude, which knows the page's text and searches 13 official German websites | The question and the last three questions with answers, after consent |

The AI is asked only when no written answer fits, or when the visitor presses "Ask the AI about this". It is told to say
"not published" when something about the project isn't on the page, instead of guessing.

## Switching the AI on

1. In the [Claude Console](https://platform.claude.com), add credit, create an API key and **set a monthly spend limit**. The model needs the standard 30-day data retention.
2. Supabase, SQL Editor: run `docs/sql/2026-12-site-chat.sql`.
3. Supabase, Edge Functions, Secrets: add `ANTHROPIC_API_KEY`. Never put the key in this repository or in a chat. The app's assistant uses the same secret.
4. In the project folder: `npx supabase login`, then `npx supabase functions deploy site-chat --project-ref xhzirajhrmmambdspqvp`
5. In `wannetto/about/index.html`, set `data-ai` to `https://xhzirajhrmmambdspqvp.supabase.co/functions/v1/site-chat` and publish.
6. In `legal.html`, fill in the transfer basis for Anthropic, and accept Anthropic's data processing terms.

To switch it off again, empty `data-ai`, or delete the function.

## What it costs, and what caps it

Visitors have no account, so anyone can reach the function. These limits are in the SQL file and hold even if someone calls it directly:
8 questions per visitor and day, 50 a day and 500 a month for everyone together. If counting fails, there is no answer.

Prices: $4 per million tokens in, $20 per million out, and $10 per 1,000 web searches (up to 2 per round here).
A rough estimate, not measured: 3 to 15 cents per question, so at most about $75 in a month with all 500 used. The spend limit in the Console is the hard stop.

## Keeping it right

- After changing the page's text or the written answers, run `node scripts/build-facts.mjs` and deploy the function again. A test fails if you forget the first part.
- Visitors are counted with a code made from their internet address. It changes every day, can't be turned back into the address, and is deleted with the first question of the next day.
- Questions and answers are neither stored nor logged on our side.
