# Legal text (privacy policy and terms of use)

The text lives in `frontend/content/legal/`, one file per document and language: `privacy.en.json`, `privacy.ar.json`, `terms.en.json`, `terms.ar.json`. The page title and the draft notice stay in `frontend/messages/*.json`.

```json
{
  "version": "1.0",
  "effective": "2026-12-15",
  "sections": [{ "title": "...", "paragraphs": ["..."] }]
}
```

Plain text only: no HTML and no Markdown. A section with an empty `title` is an opening section without a heading.

## How to change the text

1. Edit **both** language files of the document. Keep the same sections and paragraph counts.
2. In both files, bump `version` and set `effective` to the date the new text applies from (`YYYY-MM-DD`).
3. Open a PR; the backend owner reviews it like any other change. `tests/unit/legal-content.test.ts` checks that EN and AR match.
4. Merge. Git history records what users saw; tag the merge commit `legal-vX.Y` (for example `legal-v1.0`) so it is easy to find.

## Operator facts

The JSON never holds a real operator name, country or contact address. It holds the placeholders `{operatorName}`, `{operatorCountry}` and `{contactEmail}`, which `legalDocument()` (`src/lib/legal.ts`) fills on the server from these env variables (`src/lib/legal-operator.ts`):

| Placeholder         | Server-only env variable |
| ------------------- | ------------------------ |
| `{operatorName}`    | `LEGAL_OPERATOR_NAME`    |
| `{operatorCountry}` | `LEGAL_OPERATOR_COUNTRY` |
| `{contactEmail}`    | `LEGAL_CONTACT_EMAIL`    |

- Never `NEXT_PUBLIC_`.
- A production build fails with a message naming the missing or empty variables. Dev and test use the fake values of `frontend/.env.example` (`Example Operator`, `Exampleland`, `legal@example.invalid`); CI builds with them too.
- The real values are given privately by the owner and set in the hosting environment. **They are never committed**, in any language or file.
- **Any change to the operator or the contact address bumps the policy `version` and `effective` date** (step 2 above).
- `tests/unit/operator-facts.test.ts` checks that every placeholder in the JSON (both languages) has a variable and every variable has a placeholder.

## AI planner facts (from Khaled, final)

- On at launch, through OpenRouter, free models, `provider.data_collection: "deny"`.
- Always sent: the task description, file names and types, column names and kinds, row counts.
- Only with the user's per-draft consent ("share samples"): up to 5 sample rows per file, each cell cut to 200 characters.
- Never sent: the rest of the files, or any account data. The user sees a per-draft AI disclosure.
- Processors: Supabase and Vercel (Frankfurt, EU); OpenRouter (United States, so a transfer outside Egypt and the EU); Gmail SMTP for email.
- Anything not confirmed stays a marked `[OPEN ITEM: ...]` in the text: the free models and OpenRouter's retention, the legal basis for the transfer, where Gmail processes email.
