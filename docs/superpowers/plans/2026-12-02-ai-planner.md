# AI Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `planner: "ai"` turns a request and file metadata into a validated draft, with free AI only.
**Architecture:** `app/ops/shared.py` decides what may leave. `app/planner/` builds the request, calls OpenRouter and checks the answer. `drafts.py` joins them, with the template as fallback.
**Tech Stack:** Python 3.14, FastAPI, SQLAlchemy 2, Pydantic 2, `urllib` (as in `SupabaseStorage`; no new dependency).
**Spec:** `docs/superpowers/specs/2026-12-02-ai-planner-design.md` (all points approved 2026-12-02)

## Global Constraints
- Model IDs end in `:free`; no key or no model means AI is off.
- `provider: {data_collection: "deny", require_parameters: true}` on every request.
- No cell values by default; at most 5 rows a file with `share_samples: true`.
- 20 s timeout, one retry; 200,000 tokens a workspace a UTC day; 429 `PLANNER_BUDGET_EXCEEDED`.
- Red test first in every task; full suite, ruff and drift before every commit.

## Review Focus
1. A CSV with no header row: its first row must not leave as column names (Task 1).
2. A very long cell in a sample: cut to 200 characters (Task 1).
3. A column name or file name that looks like an instruction (Task 2).
4. The AI answers valid JSON with an unknown operation or column: fallback, never a stored plan (Task 3).
5. Two requests at once near the budget: the count is atomic (Task 4).

### Task 1: Privacy filter (P12.2, S-72)
**Files:** create `backend/app/ops/shared.py`; test `backend/tests/unit/test_shared_file.py`
**Produces:** `SharedFile(label, format, columns: list[SharedColumn(name, kind)], row_count, sample_rows)`; `shared_file(label, format_, content, share_samples: bool) -> SharedFile`; `HeaderLooksLikeData(ValueError)`
- [x] Tests fail: no value by default; 5 rows with consent; cells cut to 200; a header that reads as a number, date or email raises
- [x] Implement; tests pass; commit

### Task 2: Request builder (P12.3, S-71)
**Files:** create `backend/app/planner/prompt.py`; test `backend/tests/unit/test_planner_prompt.py`
**Produces:** `build_messages(prompt: str, files: list[SharedFile], contracts: list[OperationContract], locale: str) -> list[dict]`; `sent_fields(files) -> list[str]`
- [x] Tests fail: file text is only inside one JSON data block in the user message; an injected `</data>` can't close it; the system message holds no file text
- [x] Implement; tests pass; commit

### Task 3: OpenRouter client and answer check (P12.1, T12.1, T12.4, S-70, S-74)
**Files:** create `backend/app/planner/openrouter.py`, `backend/app/planner/ai.py`; modify `backend/app/config.py` (`openrouter_model`); tests `test_openrouter.py`, `test_ai_planner.py`
**Produces:** `OpenRouter(key: SecretStr, model: str).complete(messages, schema) -> Completion(text, tokens)`; `PlannerFailed(Exception)`; `plan_with_ai(client, prompt, files, locale) -> tuple[WorkflowDraft, int]`
- [x] Tests fail: a non-`:free` model is refused; the provider options are sent; one retry on timeout, 5xx and 429; the key is never in logs; schema or validator failure raises `PlannerFailed`
- [x] Implement; tests pass; commit

### Task 4: Daily budget (P12.4, T12.5, S-73)
**Files:** migration `0010_planner_usage.py`; `PlannerUsage(workspace_id, day, tokens)` in `work.py`; create `backend/app/planner/budget.py`; `docs/plan.md` §6; test `test_planner_budget.py`
**Produces:** `wait(session, ws_id, now) -> int | None` (seconds until the AI may be used again; Task 5 raises the 429); `spend(session, ws_id, tokens, now)` is an upsert
- [x] Tests fail: at 200,000 it gives the wait; the next UTC day it is None; two spends add up
- [x] Implement; tests pass on SQLite; commit
- [ ] Tests pass on Postgres (CI, when the PR opens)

### Task 5: API, fallback and disclosure (T12.2, T12.3, T12.4)
**Files:** modify `backend/app/api/v1/drafts.py`, `contracts/error-codes.json` (Change Request: `PLANNER_BUDGET_EXCEEDED`, `PLANNER_UNAVAILABLE`, warning `AI_FALLBACK`); test `test_ai_drafts_api.py`
- [x] Tests fail: the captured request has no cell values by default and 5 rows with consent; `planner.called` is audited with the consent; a failure with 2 csv/json files gives a template draft with `AI_FALLBACK`; otherwise 503 `PLANNER_UNAVAILABLE`; the injected column name never reaches approval
- [x] Implement; tests pass; commit
- [ ] The frontend agrees to the Change Request (issue #1)

### Task 6: 20 test prompts (T12.6)
**Files:** create `backend/scripts/eval_planner.py`, `backend/tests/fixtures/planner_prompts.json` (10 AR, 10 EN)
- [ ] With a real key: at least 17 of 20 drafts valid; record the model and result in the session log
