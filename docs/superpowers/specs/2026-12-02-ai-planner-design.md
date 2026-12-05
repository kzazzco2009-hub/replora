# Phase 12: AI planner (backend), short design

**Status:** Developer A approved the design on 2026-12-02, with free AI models only. The points marked *(new)* were added after that, and Developer A approved them the same day.

**Why:** a user describes a task in Arabic or English and gets a workflow to check and approve.
**Covers:** P12.1–P12.4, T12.1–T12.6, S-70–S-74. **Not here:** the screens (P12.5, frontend).
**It fails if:** file values leave without consent, an unchecked plan reaches approval, or it costs money.

## Approaches
| Approach | Trade-off | |
|---|---|---|
| The AI writes the whole workflow in a fixed format | More freedom, needs strict checks | **Chosen** (P12.1 asks for it) |
| The AI only picks a template and columns | Safer and simpler, but doesn't meet P12.1 | No |

## Design
1. **Sent by default:** the request, file names, types, column names, row counts, the operation list. No cell values.
2. **Samples:** up to 5 rows a file, only with `share_samples: true`. The consent goes in the audit log (`planner.called`).
3. **Safety:** file text is in delimited data blocks. The answer must match the schema, and the existing validator checks it. The AI never approves or runs anything.
4. **Failure:** 20 s timeout, one retry, then the template if one fits, or a clear error. The user is told either way.
5. **Budget:** 200,000 tokens a workspace a day, kept in a new table. Over it: 429 `PLANNER_BUDGET_EXCEEDED`.
6. **Free only:** the model ID must end in `:free`. Anything else, an unset model or an unset key means the AI planner is off. No money is ever spent.
7. **Privacy on free models** *(new)*: every request sends `provider: {data_collection: "deny", require_parameters: true}`. If no free provider accepts that, the template is used.
8. **Shared limit** *(new)*: OpenRouter's free limit (20 a minute, 50 a day, or 1000 a day after buying 10 credits once) belongs to our account, so all workspaces share it. Its 429 counts as an AI failure (point 4).

**Contract:** new error and warning codes need a Change Request. `ai_disclosure` already exists.
**My calls:** the `:free` rule, the 20 s timeout, 5 rows, 200,000 tokens.
**Left to the builder:** file layout, prompt wording.
**Needed later:** an OpenRouter key and a model for T12.6.
