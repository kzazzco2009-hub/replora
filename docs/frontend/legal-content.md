# Legal content (privacy policy and terms of use)

Both pages are a **DRAFT** until legal counsel reviews them. The DRAFT notice and the `[DRAFT - needs legal review]` tag on every paragraph stay until then. Anything not confirmed is written in the text as `[OPEN ITEM: ...]`, never guessed.

## Where the text lives

`privacy.*` and `terms.*` in `frontend/messages/en.json` and `ar.json`; pages in `frontend/src/app/[locale]/(public)/`.

## Operator facts

The text never holds a real operator name, country or contact address. It holds placeholders, and the server fills them in:

| Placeholder         | Server-only env variable |
| ------------------- | ------------------------ |
| `{operatorName}`    | `LEGAL_OPERATOR_NAME`    |
| `{operatorCountry}` | `LEGAL_OPERATOR_COUNTRY` |
| `{contactEmail}`    | `LEGAL_CONTACT_EMAIL`    |

- Never `NEXT_PUBLIC_`. Code: `frontend/src/lib/legal/operator-facts.ts`.
- A production build fails with a message naming the missing or empty variables. Dev and test use the fake values of `frontend/.env.example` (`Example Operator`, `Exampleland`, `legal@example.invalid`).
- The real values are given privately by the owner and set in the hosting environment. **They are never committed**, in any language or file.
- A unit test checks that every placeholder in the JSON (both languages) has a variable and every variable has a placeholder.
- CI builds with the fake values.

## Changing the policy

Any change to the operator or the contact address bumps the policy version and its effective date. [OPEN ITEM: the pages do not show a version or an effective date yet; add them with the first reviewed text.]

## AI planner facts (Khaled, final)

- On at launch, through OpenRouter, free models, `provider.data_collection: "deny"`.
- Always sent: the task description, file names and types, column names and kinds, row counts.
- Only with the user's per-draft consent ("share samples"): up to 5 sample rows per file, each cell cut to 200 characters.
- Never sent: the rest of the files, or any account data. The user sees a per-draft AI disclosure.
- Processors: Supabase and Vercel (Frankfurt, EU); OpenRouter (United States, so a transfer outside Egypt and the EU); Gmail SMTP for email.

## Cookies (as the code defines them)

`replora_access` 15 minutes and `replora_refresh` 30 days (`backend/app/auth/tokens.py`, `sessions.py`); `replora_csrf` 30 days (`backend/app/api/csrf.py`, the refresh lifetime); `replora_mfa_challenge` 5 minutes (`backend/app/auth/one_time.py`); `theme` 1 year (`frontend/src/lib/theme-cookie.ts`); `NEXT_LOCALE` (next-intl; the app sets no max-age, so its lifetime is an open item in the text).
