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
