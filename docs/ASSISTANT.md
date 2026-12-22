# The assistant

This is the assistant inside the app. The chat on the project website is described in [WEBSITE-CHAT.md](WEBSITE-CHAT.md).

"Ask Verdiento" gives three kinds of answer and always says which one it is.

| Label | Where it comes from | Leaves the device? |
|---|---|---|
| From your data | Your own shifts and paydays | No |
| Checked on (date) | `api/v1/rules/de.json`: written answers, each with its source and review date | No |
| AI answer | Claude, searching 13 official German websites | The question without personal details, and recent answers, after consent |

Without setup, the first two work for everyone and unknown questions get a list of official offices instead of a guess.
An AI answer that cites no official page is marked "Please don't rely on it".

What may reach the AI, and what never does: [the privacy rules](WEBSITE-CHAT.md#privacy-rules).

## Turning on the AI part

It costs money per question. Web search is $10 per 1,000 searches (up to 3 per round here) plus the model's tokens
($4 per million in, $20 per million out). The limits in the SQL file cap it: 10 questions per account and 100 in total a day.

1. In the [Claude Console](https://platform.claude.com), create an API key and set a monthly spend limit. The model needs the standard 30-day data retention.
2. Supabase, SQL Editor: run `docs/sql/2026-12-assistant.sql`.
3. Supabase, Edge Functions, Secrets: add `ANTHROPIC_API_KEY`. Never put it in this repository or in a chat.
4. Deploy the function from the project folder: `npx supabase functions deploy ask --project-ref xhzirajhrmmambdspqvp`
5. In `config.js`, set `assistantUrl` to `https://xhzirajhrmmambdspqvp.supabase.co/functions/v1/ask`.
6. In `legal.html`, fill in the transfer basis for Anthropic, and accept Anthropic's data processing terms.

## Keeping it right

- The [rules workflow](../.github/workflows/rates.yml) compares every source page with the expected wording each Monday and opens one GitHub issue if something changed, is missing or is due for review.
- To confirm an answer: read its source, correct the text if needed, set `checked` to today and `reviewBy` to the next sensible date.
- After `reviewBy`, the app itself says the answer is due for a review.
- Run it yourself: `node scripts/check-rules.mjs`. It confirms that the key wording is still there; it can't judge meaning, so a person decides.
