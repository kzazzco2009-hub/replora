# Legal text (privacy policy and terms of use)

The text lives in `frontend/content/legal/`, one file per document and language: `privacy.en.json`, `privacy.ar.json`, `terms.en.json`, `terms.ar.json`. The page titles stay in `frontend/messages/*.json`.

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

## Facts the text depends on

Change the text, in the same PR, when one of these changes:

- **AI is off in production** (`docs/decisions.md`, 2026-12-04), so the policy says no AI service gets any data. Turning AI on needs a new decision **and** a new policy version first: what is sent, to whom, in which country, and the legal basis for that transfer.
- Scans are read inside the app (D6). Hosting is Supabase and Vercel in Frankfurt; email goes through Gmail SMTP.
- Retention: `backend/app/retention.py`. Backups: the last four, encrypted, at least weekly (`docs/backups.md`).

## Before go-live

- Set the three operator variables in the hosting environment (production and preview).
- Set `effective` to the day the site opens.
- Check that the daily clean-up runs in production (P19.3): the retention periods depend on it.
