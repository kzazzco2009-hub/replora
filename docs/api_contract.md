# Replora — API Contract v1 (Backend ⇄ Frontend)

This contract is what lets the two developers work at the same time. **Draft agreed at Gate G0. Frozen as `contracts/openapi.json` at P8.7 (2026-12-01, `info.version` 1.0.0).** Any change now follows §9, and CI enforces it.

**Revision 2026-11-24 (issue #1 G0 agreement):** `GET /auth/csrf` (§2); server-side sha256, so `sha256` is removed from `upload-intent` (§4); `GET /limits` (§5); full-definition PATCH, the `params_schema` subset and `explanation` keys (§6); draft shapes for `Column`, `RunSummary`, `OutputArtifact`, `Lineage` and `AuditEvent`; preview `status`/`q` instead of `filter=` (§7); staged freeze and `openapi.json` generated from stubs (§0, §10).

**Revision 2026-11-24 (G0 must-haves):** MFA login challenge (§2), sessions list and revoke (§2), `timezone` in `PATCH /auth/me` (§2), workspace deletion (§3), onboarding samples endpoint and the cross-origin upload note (§4), run state rules (§7). New error codes: `MFA_CHALLENGE_INVALID`, `PERSONAL_WORKSPACE_UNDELETABLE`, `DRAFT_INVALID`, `INVALID_STATE_TRANSITION`.

**Revision 2026-11-25 (issue #1, §2 error codes):** the §2 `problem_codes` in `contracts/error-codes.json`; the 401 vs 400 rule (§1); `POST /auth/register` always returns 202 with no body (S‑26).

## 0. Freeze schedule
- From B0, `contracts/openapi.json` is **generated from FastAPI route stubs** (real Pydantic request and response models, handlers return 501 `application/problem+json` with `code: "NOT_IMPLEMENTED"`). Request bodies reject unknown fields (422). §2 auth stubs: P0.5 part 2. `ExportStatus.status` is proposed as `pending | ready | failed` (confirm at G5). It is never hand-written, so the frontend can generate its client from day one.
- The contract freezes **per section** when its backend phase passes its gate: auth (§2, §3) at G5, files (§4) at G6, operations, drafts, runs and outputs (§5–§7) at G8. The whole of v1 is frozen at P8.7.
- Until a section is frozen, changes are made by PR with the other developer's review. After it is frozen, changes follow §9.

## 1. Conventions
- **Base URL:** `/api/v1`. The browser always calls the same origin, because Next.js rewrites `/api/*` to the backend in both local and production.
- **Format:** JSON (UTF‑8). Field names are `snake_case`. IDs are UUIDv7 strings. Timestamps are ISO‑8601 UTC (`2026-11-23T10:00:00Z`). Money and decimals are **strings** (`"190.00"`) so no precision is lost.
- **Auth:** the `replora_access` and `replora_refresh` cookies are HttpOnly. The `replora_csrf` cookie is readable, and its value is sent as the `X-CSRF-Token` header on POST, PUT, PATCH and DELETE, **including** `login` and `register` (login CSRF). The client gets the cookie from `GET /auth/csrf` when the app starts and the cookie is missing. The token is rotated after login and logout.
- **Workspace scope:** workspace resources live under `/workspaces/{ws_id}/...`.
- **Pagination:** cursor-based. Request `?limit=25&cursor=<opaque>`; the response has `{ "items": [...], "next_cursor": "…" | null }`. `limit` ≤ 100.
- **Caching:** GET responses carry an `ETag`. The client sends `If-None-Match` and gets a 304 if nothing changed. Every successful JSON GET has an opaque `ETag` that changes whenever any field of the body does; error responses have none. Treat it as opaque (a draft's `ETag` is not its `plan_hash`). `Cache-Control` is `private, no-cache` unless an endpoint states otherwise (`/operations` and `/limits`: `public, max-age=3600`). The browser's HTTP cache does the revalidation by itself, so the client needs no code for it.
- **Idempotency:** `Idempotency-Key: <uuid>` is required on `POST /runs` and `POST /runs/{id}/approve`.
- **Optimistic concurrency:** `PATCH` on drafts and workflows **requires** `If-Match: <etag>`. A missing header gives 428 and a stale ETag gives 412 `PRECONDITION_FAILED`.
- **Correlation:** every response has an `X-Request-ID` header, and problem+json includes it as `correlation_id`.
- **Errors:** RFC 9457 `application/problem+json`:
```json
{ "type": "about:blank", "title": "Validation failed", "status": 422,
  "code": "PORT_TYPE_MISMATCH", "detail": "…", "correlation_id": "01J…",
  "errors": [{ "path": "nodes[2].inputs.left", "code": "PORT_TYPE_MISMATCH", "params": {"expected":"TabularArtifact","got":"TextDocumentArtifact"} }] }
```
  The frontend shows translated messages keyed by `code` (`contracts/error-codes.json`), never `detail`.
- **401 vs 400:** 401 always means "no session (or it expired), go to sign-in": `UNAUTHENTICATED`, or `INVALID_CREDENTIALS` on login, `MFA_CHALLENGE_INVALID` on the challenge. A wrong secret while a session or a challenge exists is **400** (`MFA_CODE_INVALID`, `PASSWORD_INCORRECT`, `TOKEN_INVALID`), and the user stays on the form.
- **Status codes:** 200, 201, 202 (accepted async), 204, 304, 400, 401, 403 (CSRF or authenticated but not allowed in this workspace), 404 (missing **or not yours**), 409 (conflict or idempotency mismatch), 413 (`FILE_TOO_LARGE`, `QUOTA_EXCEEDED`, or `BODY_TOO_LARGE`: any request body under `/api/` over 1 MiB, except the storage upload PUT; S‑53), 415, 422, 429 (with `Retry-After`), 500.

## 2. Auth
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/auth/csrf` | — | 204 + sets the `replora_csrf` cookie (no auth needed) |
| POST | `/auth/register` | `{email, password, display_name, locale, timezone?}`; `timezone` is the browser's IANA name, validated like `PATCH /auth/me`, default `UTC`, ignored for an existing account (CR 2026-12-08) | 202, no body, in every case (S‑26): a new address gets the verification email, an existing account gets a notice email. The client gets the `User` after the first login |
| POST | `/auth/login` | `{email, password}` | 200 `User` + cookies, **or** 200 `{mfa_required: true}` + challenge cookie (see below) |
| POST | `/auth/logout` | — | 204, clears cookies, revokes the session |
| POST | `/auth/refresh` | — (refresh cookie) | 204 + rotated cookies |
| GET | `/auth/me` | — | 200 `Me` = `User` + `memberships[]` |
| PATCH | `/auth/me` | `{display_name?, locale?, theme?, timezone?}` (`timezone` is an IANA name, e.g. `Africa/Cairo`) | 200 `User` |
| POST | `/auth/verify-email` | `{token}` | 204 |
| POST | `/auth/password/forgot` | `{email}` | 202 (always) |
| POST | `/auth/password/reset` | `{token, password}` | 204 |
| POST | `/auth/mfa/enroll` | — | 200 `{otpauth_uri, recovery_codes[]}` (shown once; MFA is not active yet) |
| POST | `/auth/mfa/enroll/confirm` | `{code}` | 204 (activates MFA) |
| POST | `/auth/mfa/challenge` | `{code}` **or** `{recovery_code}` (+ challenge cookie) | 200 `User` + session cookies; the challenge cookie is cleared · 401 `MFA_CHALLENGE_INVALID` · 422 `MFA_CODE_OR_RECOVERY_REQUIRED` (on `body`) when both or neither are sent |
| DELETE | `/auth/mfa` | `{password, code}` | 204 |
| POST | `/auth/me/export` | — | 202 `{export_id}`, then `GET /auth/me/export/{id}` returns `{status, url?}` |
| DELETE | `/auth/me` | `{password}` | 202 (deletion scheduled after the grace period) |
| GET | `/auth/sessions` | — | `Session[]` (my active sessions) |
| DELETE | `/auth/sessions/{id}` | — | 204 (revokes it; revoking the current session also clears its cookies) |

`User = {id, email, display_name, locale: "ar"|"en", theme: "light"|"dark"|"system", timezone, mfa_enabled: bool, email_verified: bool, created_at}`
`Session = {id, user_agent, created_at, expires_at, current: bool}`

**MFA login:** when MFA is enabled, `/auth/login` returns 200 `{mfa_required: true}` and sets a `replora_mfa_challenge` cookie (HttpOnly, Secure, SameSite=Lax, 5 minutes, single use, stored hashed and bound to the user). No session cookies are issued yet. The client then calls `/auth/mfa/challenge`; the backend identifies the user from the challenge cookie. Wrong codes count toward the login throttle (P5.7). A missing, expired or used challenge returns 401 `MFA_CHALLENGE_INVALID`, and the client goes back to the sign-in form.

## 3. Workspaces and members
| Method | Path | Body | Response | Permission |
|---|---|---|---|---|
| GET | `/workspaces` | — | `Workspace[]` (mine) | auth |
| POST | `/workspaces` | `{name}` | 201 `Workspace` | auth |
| DELETE | `/workspaces/{ws}` | — | 204 (deletes the workspace with its files, runs and workflows) · 409 `PERSONAL_WORKSPACE_UNDELETABLE` | owner only |
| GET | `/workspaces/{ws}/members` | — | `Member[]` | any member |
| POST | `/workspaces/{ws}/invitations` | `{email, role}` | 201 `Invitation` | members.manage |
| GET | `/workspaces/{ws}/invitations` | — | `Invitation[]` | members.manage |
| DELETE | `/workspaces/{ws}/invitations/{id}` | — | 204 (revoke) | members.manage |
| POST | `/invitations/accept` | `{token}` | 200 `Workspace` | auth (email must match) |
| PATCH | `/workspaces/{ws}/members/{user_id}` | `{role}` | 200 `Member` | members.manage |
| DELETE | `/workspaces/{ws}/members/{user_id}` | — | 204 | members.manage |
| GET | `/workspaces/{ws}/audit` | `?cursor&limit` | page of `AuditEvent` | audit.read |

`Workspace = {id, name, role, created_at}` · `Member = {user_id, email, display_name, role: "owner"|"admin"|"member"|"viewer"}` · `Invitation = {id, email, role, invited_by, expires_at, status: "pending"|"accepted"|"revoked"|"expired"}`

## 4. Files (direct-to-storage upload)
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/workspaces/{ws}/files/upload-intent` | `{display_name, size, content_type}` | 201 `{file_id, upload: {url, method: "PUT", headers: {...}, expires_at}}` · 413 `FILE_TOO_LARGE` / `QUOTA_EXCEEDED` |
| *(PUT)* | `upload.url` | raw bytes | 200 (local: backend endpoint; prod: Supabase signed URL) |
| POST | `/workspaces/{ws}/files/{id}/complete` | — | 200 `File` (status `ready` or `rejected` + `rejection_code`) |
| POST | `/workspaces/{ws}/files/samples` | — | 201 `File[]` (the server copies the bundled onboarding sample files into the workspace, status `ready`; no browser upload) |
| GET | `/workspaces/{ws}/files` | `?cursor&limit&type` | page of `File` |
| GET | `/workspaces/{ws}/files/{id}` | — | `File` |
| GET | `/workspaces/{ws}/files/{id}/download` | — | 200 `{url, expires_at}` |
| DELETE | `/workspaces/{ws}/files/{id}` | — | 204 |

`File = {id, display_name, detected_type: "csv"|"xlsx"|…|"zip", size, sha256, status: "pending"|"ready"|"rejected", rejection_code?, members?: [{path, detected_type, size}], uploaded_by, created_at, expires_at}`

`rejection_code` is one of `rejection_codes` in `contracts/error-codes.json` (an enum in `openapi.json`). The frontend translates each one.

**Integrity:** the server computes `sha256` on `complete`, because it reads the file there anyway for magic-byte detection, and a client-supplied hash cannot be trusted. The browser does not hash files. `size` declared at intent must match the stored size.

**Frontend rule:** use the `upload.url`, `method` and `headers` exactly as returned. Never build storage URLs yourself.

**Cross-origin note:** the `upload.url` PUT is the only browser request that may be cross-origin. Every API call is same-origin under `/api`, so the API itself needs no CORS. Locally `upload.url` is a same-origin `/api/v1/...` URL, so `connect-src 'self'` is enough. In production it is a Supabase Storage signed URL, so the CSP `connect-src` adds the storage origin, taken from an environment variable (one CSP code path for every environment). The storage CORS setup is verified in the P8.8 spike.

## 5. Operations (registry)
| Method | Path | Response | Cache |
|---|---|---|---|
| GET | `/operations` | `OperationContract[]` | `public, max-age=3600` |
| GET | `/limits` | `Limits` | `public, max-age=3600` |

Both endpoints are **public**: no session is needed, and the answer is the same for every user (hence the public cache).

`OperationContract = {id, version, title_key, inputs: [Port], outputs: [Port], params_schema (JSON Schema)}` · `Port = {name, artifact_type, required}`
`artifact_type` is one of the 11 kinds (P1.1): `RawFile`, `ArchiveManifest`, `TabularArtifact`, `TextDocumentArtifact`, `PagedArtifact`, `PresentationArtifact`, `ImageArtifact`, `StructuredObjectArtifact`, `ValidationReport`, `ComparisonReport`, `OutputFile`. Ports connect only when the types match exactly.
`Limits = {max_file_size, max_files_per_run, max_nodes, max_depth, max_fan_in, max_fan_out, workspace_quota}` (bytes and counts; today 50 MiB, 10, 30, 10, 10, 10, and the quota). The frontend reads limits from here and never hard-codes them.

**Supported `params_schema` subset** (so the frontend can render a form from it): `string`, `integer`, `boolean`, `enum`, and `array` of strings. Decimals are `string` with a `pattern`. `x-replora-widget: "column"` means "pick a column from an input port"; `x-replora-port` names that port when a step has two. `format: "formula"` is the formula language of `ops_step2b_design.md`; a formula that can't be read breaks the rule `format`. No `oneOf`, `anyOf` or `$ref`.

## 6. Drafts (planning and validation)
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/templates` | — | `Template[]` = `{id, title_key, description_key, required_inputs}` (public cache 1 h) |
| POST | `/workspaces/{ws}/drafts` | `{file_ids[], prompt, planner: "template"|"ai", template_id?, share_samples: false}` | 201 `Draft` |
| GET | `/workspaces/{ws}/drafts/{id}` | — | `Draft` + `ETag` |
| PATCH | `/workspaces/{ws}/drafts/{id}` | `{definition}` (the **full** definition) + `If-Match` | 200 `Draft` (re-validated, new plan_hash) · 412 if stale |

**PATCH rule:** the client always sends the complete `definition`. The parameter form edits only parameters, but the request carries the whole definition. The server re-validates it and computes the new `plan_hash` in one place.

`planner: "mock"` exists only in test builds and is never exposed in production.

`Draft = {id, prompt, planner, definition: WorkflowDefinition, plan_hash, explanation: Explanation, ai_disclosure: {sent_fields[], samples_sent: bool}, validation: ValidationReport, created_at}`
`Explanation = {key?, params?, text?}`. The TemplatePlanner returns `key` + `params` only (no free text), and the frontend translates the key. The AI planner (Phase 12) returns `text`, written in `user.locale`.
`ValidationReport = {valid: bool, errors: [Issue], warnings: [Issue]}` · `Issue = {code, path, node_id?, params}`
`WorkflowDefinition` = the JSON Schema in `contracts/schemas/workflow_definition.json` (Phase 1). Until then, the stubs document it as a named `object` schema.

**Stub details (P0.5 part 4b, proposed):**
- `Template.required_inputs = [{title_key, artifact_type}]`, for example the left and right files of a reconciliation.
- `POST`, `GET` and `PATCH` all return the draft's `ETag`.
- `DraftCreate` limits: `file_ids` 1–10 (P6.7, `TOO_SHORT` / `TOO_LONG`) and `prompt` ≤ 4,000 characters (S‑53).
- `If-Match` is optional in the schema, so a missing header is answered with 428 `PRECONDITION_REQUIRED`, not 422.

## 7. Runs
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/workspaces/{ws}/runs` | `{draft_id}` **or** `{workflow_id, version, file_ids[]}` | 201 `Run` (state `AWAITING_APPROVAL` or `NEEDS_REVIEW`) |
| POST | `/workspaces/{ws}/runs/{id}/approve` | `{plan_hash}` | 202 `Run` (state `QUEUED`); 409 `PLAN_HASH_MISMATCH` |
| POST | `/workspaces/{ws}/runs/{id}/resolve` | `{plan_hash, choices: [{code, path, value}]}` | 200 `Run` (state `AWAITING_APPROVAL`, new `plan_hash`); 409 `PLAN_HASH_MISMATCH` |
| POST | `/workspaces/{ws}/runs/{id}/cancel` | — | 202 `Run` (`CANCEL_REQUESTED`), or `CANCELLED` from `NEEDS_REVIEW` |
| GET | `/workspaces/{ws}/runs` | `?cursor&limit&state` | page of `RunSummary` |
| GET | `/workspaces/{ws}/runs/{id}` | — | `Run` |
| GET | `/workspaces/{ws}/runs/{id}/events` | `?after=<seq>` | `{events: [RunEvent], last_seq}` |
| GET | `/workspaces/{ws}/runs/{id}/outputs` | — | `OutputArtifact[]` |
| GET | `/workspaces/{ws}/runs/{id}/outputs/{artifact_id}/preview` | `?offset=0&limit=100&status=matched\|value_diff\|missing_left\|missing_right&q=<text>` | `{columns: [Column], rows: [{row, status, cells: [...]}], total, offset}` (`row` is the number the lineage path takes; `status` is null outside a reconciliation) |
| GET | `/workspaces/{ws}/runs/{id}/outputs/{artifact_id}/download` | — | `{url, expires_at}` |
| GET | `/workspaces/{ws}/runs/{id}/outputs/{artifact_id}/rows/{row}/lineage` | — | `Lineage` |
| GET | `/workspaces/{ws}/runs/{id}/scan` | — | `{language, low_confidence, pages: [{page, lines: [{line, text, confidence}]}]}`: what the run's `ocr` step read (`ocr_review_design.md`) |
| GET | `/workspaces/{ws}/runs/{id}/scan/pages/{page}/image` | — | The page as a JPEG, never cached |

`Run = {id, state, plan_hash, definition, draft_id?, nodes: [{node_id, operation_id, state, attempt, started_at, finished_at, error_code?, warnings[]}], summary?: {matched, value_diff, missing_left, missing_right}, approved_by?, approved_at?, approval_expires_at?, created_at, finished_at?, review_issues: [Issue], failure_issues: [Issue]}`. `approval_expires_at` is set only while `AWAITING_APPROVAL` (`state_since + APPROVAL_TTL_HOURS`, default 24 h); after it the run is `EXPIRED`. `draft_id` names the draft the run started from (CR 2026-12-06); a replay has none, and its `definition.workflow_id` and `workflow_version` name the saved version it runs. `failure_issues` says why a `FAILED` run failed: the run-level issues (`RUN_TIMEOUT`, `RUN_CRASHED`, `OUTPUT_MISSING`) and the node ones (`NODE_FAILED`, `NODE_SKIPPED`, also shown on `nodes[]`); it is empty in every other state (CR 2026-12-08, additive).
`state ∈ DRAFT | VALIDATED | AWAITING_APPROVAL | QUEUED | RUNNING | NEEDS_REVIEW | SUCCEEDED | PARTIAL | FAILED | CANCEL_REQUESTED | CANCELLED | EXPIRED`
**State rules:**
- `POST /runs` from a draft whose `validation.valid` is `false` returns 422 `DRAFT_INVALID` with the validation issues in `errors`. No run is created.
- `approve` is allowed **only** in `AWAITING_APPROVAL`. In any other state, including `NEEDS_REVIEW`, it returns 409 `INVALID_STATE_TRANSITION` with `params: {from, action}`.
- `cancel` is allowed in `AWAITING_APPROVAL`, `QUEUED` and `RUNNING` (→ `CANCEL_REQUESTED`), and in `NEEDS_REVIEW`, where nothing is running, so it goes straight to `CANCELLED`. In a terminal state it returns 409 `INVALID_STATE_TRANSITION`.
- `NEEDS_REVIEW` is resolved by a user decision (for example a date format or a column mapping). The open questions are `Run.review_issues`; each `Issue` lists its allowed answers in `params.options`. A warning that offers no other choice lists `["continue"]`: answering `continue` accepts it on that node (`Node.accepted_warnings`, part of the plan and its `plan_hash`), so the approved run carries on past it. A choice such as a date order sets the node's parameter instead. (CR 2026-12-06, additive: `accepted_warnings` is omitted when empty, so existing plan hashes do not change.) `POST …/resolve` answers them with one `{code, path, value}` per issue, plus the `plan_hash` the user reviewed. The decision produces a new `plan_hash` and returns the run to `AWAITING_APPROVAL`, where it must be approved again. Outside `NEEDS_REVIEW`, `resolve` returns 409 `INVALID_STATE_TRANSITION`. It needs an `Idempotency-Key`.

**Transition table (P1.5, `backend/app/core/run_state.py`).** Every pair not listed is illegal (409 `INVALID_STATE_TRANSITION`, `params: {from, action}`). `SUCCEEDED`, `PARTIAL`, `FAILED`, `CANCELLED` and `EXPIRED` are terminal.

| From | Action | To |
|---|---|---|
| `DRAFT` | validate | `VALIDATED` |
| `VALIDATED` | request_approval · request_review | `AWAITING_APPROVAL` · `NEEDS_REVIEW` |
| `AWAITING_APPROVAL` | approve · expire (24 h) · cancel | `QUEUED` · `EXPIRED` · `CANCEL_REQUESTED` |
| `NEEDS_REVIEW` | resolve · cancel | `AWAITING_APPROVAL` · `CANCELLED` |
| `QUEUED` | start · cancel | `RUNNING` · `CANCEL_REQUESTED` |
| `RUNNING` | succeed · finish_partial · fail · request_review · cancel | `SUCCEEDED` · `PARTIAL` · `FAILED` · `NEEDS_REVIEW` · `CANCEL_REQUESTED` |
| `CANCEL_REQUESTED` | confirm_cancel (between nodes) | `CANCELLED` |

**Draft shapes (locked at G1):**
- `Column = {name, type: "string"|"decimal"|"integer"|"date"|"boolean", nullable: bool}`
- `RunSummary = {id, state, title, created_at, finished_at?, summary?}`
- `OutputArtifact = {id, name, type, format, size, row_count?, created_at}`
- `Lineage = {sources: [{file_id, member_path?, row, page?}], sources_total?, operations: [{id, version}]}` (`sources_total` is set when a row was made from more source rows than the 100 listed; table exports have lineage too since Operations v2 Step 2a)
- `AuditEvent = {id, actor_id, action, target_type, target_id, created_at}` (§3)
  - `action`: `workspace.created`, `member.invited`, `member.invitation_revoked`, `member.joined`, `member.role_changed`, `member.removed`, `file.uploaded`, `file.downloaded`, `file.deleted`, `workflow.saved`, `workflow.deleted`, `run.created`, `run.approved`, `run.cancelled`, `output.downloaded`, `planner.called`. Auth events (login, logout, reset) are audited too (P5.7) but have no workspace, so this endpoint never returns them.
  - `target_type`: `workspace`, `invitation`, `member` (`target_id` is the user id), `file`, `workflow`, `draft`, `run`, `output`.

`RunEvent = {seq, type, node_id?, payload, created_at}`, a union discriminated by `type` (agreed on #1, 7218456147):
- `state_changed`: `payload = {state: RunState}`; `node_id` is null. Every state the run enters gets one, `RUNNING` included.
- `node_finished`: `payload = {warnings: Issue[]}`; `node_id` is required.
- `warning`: `payload = {issue: Issue}`.

`seq` is 1, 2, … within a run, strictly increasing (unique per run in the DB). There is no `node_started`: the worker records a node only when it finishes, so the node after the last finished one is the running one.

**Stub details (P0.5 parts 4c and 4d, proposed):**
- `Idempotency-Key` is a required UUID header. When it's missing, the answer is 422 `MISSING` at `header.Idempotency-Key`. A reuse with a different body is 409 `IDEMPOTENCY_KEY_MISMATCH`.
- `RunState` is a named enum. `RunNode.state` is a string until P1.5 (G1). `RunNode.warnings` is a list of `Issue`.
- A preview row is `{row, status, cells}`. A cell is `string | integer | boolean | null`. Decimals and dates are strings (D14). An `integer` cell stays within ±(2^53 − 1); a column with larger values is `decimal`. The preview takes `limit` 1–100 and `q` ≤ 200 characters.
- `OutputArtifact.type` is the §5 `ArtifactType`.

**Polling contract:** while the state is `QUEUED`, `RUNNING` or `CANCEL_REQUESTED`, poll `events?after=last_seq` every 1 s, backing off to 5 s. Stop when the state is terminal. (SSE may be added later without breaking this.)

## 8. Workflows and replay (Phase 13)
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/workspaces/{ws}/workflows` | `{name, draft_id, run_id?}`; optional `Idempotency-Key` (CR 2026-12-06) | 201 `Workflow` (version 1); a retry with the same key answers the same workflow; 409 `IDEMPOTENCY_KEY_MISMATCH` for another name, draft or run. With `run_id` (a run of that draft, else 404) it saves the definition the run used, with its review answers, instead of the draft's current one (CR 2026-12-08) |
| GET | `/workspaces/{ws}/workflows` | `?cursor&limit&q&run_id`; `run_id` keeps only the workflows saved from that run (CR 2026-12-08) | page of `Workflow` |
| GET | `/workspaces/{ws}/workflows/{id}` | — | `Workflow` + `versions[]` |
| GET | `/workspaces/{ws}/workflows/{id}/versions/{v}` | — | `WorkflowVersion` |
| POST | `/workspaces/{ws}/workflows/{id}/replay-check` | `{file_ids[]}` | `{compatible: bool, drift: [{input, expected_columns, found_columns, suggestions}]}` |
| POST | `/workspaces/{ws}/workflows/{id}/versions` | `{base_version, mapping}` | 201 `WorkflowVersion` (new version) |
| PUT | `/workspaces/{ws}/workflows/{id}/schedule` | `{plan_hash, days: [1..7], patterns: [..]}` (needs `runs.approve`) | `Schedule`; 409 `PLAN_HASH_MISMATCH` if it isn't the latest version's plan (CR 2026-12-25) |
| DELETE | `/workspaces/{ws}/workflows/{id}/schedule` | — (needs `runs.approve`) | 204; 404 without a schedule (CR 2026-12-25) |
| DELETE | `/workspaces/{ws}/workflows/{id}` | — | 204 (soft delete); its schedule goes with it |

**Stub details (P0.5 part 4e, proposed):**
- `Workflow = {id, name, latest_version, created_by, created_at}`. `GET /{id}` returns `WorkflowDetail`, which adds `versions: [{version, plan_hash, created_at}]` and `schedule` (or null).
- `Schedule = {plan_hash, days, patterns, approved_by, next_run_at, last_at, last_outcome, last_run_id}`. Days are ISO week days in UTC; there is one pattern per input, in order. `last_outcome` is `started`, `needs_review`, `needs_approval`, `no_file`, `unreadable_file` or `stopped` (`ops_schedules_design.md`).
- `WorkflowVersion = {workflow_id, version, definition, plan_hash, created_at}`, immutable.
- `drift[].suggestions = [{expected, found}]`.
- `mapping` is per input: `{input: {expected column: column found}}`, keyed like `drift[].input`. An input left out keeps its columns. An unknown input or column is a 422.
- A new version that isn't built on `latest_version` gets 409 `BASE_VERSION_STALE`.

## 9. Change Request process (after a freeze)
1. Open a PR that edits `contracts/` **only**, with the label `contract-change`, describing the change, the reason and the impact on the other side.
2. It must be backward compatible within v1 (add optional fields or new endpoints). A breaking change requires `/api/v2`.
3. Both developers approve. The backend updates fixtures and tests, and the frontend regenerates the client. The merge happens only when both sides are green.
4. **Enforced by CI (P8.7):** the `Contract freeze (v1)` job fails on any pull request that changes `contracts/` without the `contract-change` label. The `openapi.json` drift check still requires the file to match the code exactly.

## 10. Shared artifacts in `contracts/`
```
contracts/
├── openapi.json            generated from the backend route stubs (B0 onward), committed, CI drift check
├── error-codes.json        every error code (frontend translates each one; parity test)
├── schemas/                JSON Schemas for domain models, generated (P1.6), CI drift check
└── fixtures/
    ├── domain/*.json       valid / invalid golden cases per schema (P1.6)
    ├── auth/*.json         request/response pairs
    ├── files/*.json
    ├── drafts/*.json
    ├── runs/*.json         including every run state
    └── files-binary/       sample ZIP/CSV/JSON used by both backend tests and E2E
```
- **Backend:** tests assert that the real responses validate against `openapi.json` and match the fixture shapes.
- **Backend:** fixtures for every §2 auth endpoint and `error-codes.json` are delivered in B0/B1, and B5 tests assert that real responses match them.
- **Frontend:** a CI check asserts that `ar.json` and `en.json` have the same keys and that every code in `error-codes.json` has a translation in both languages.
- **Frontend:** the MSW handlers serve these fixtures, and the TS types are generated from `openapi.json` (`pnpm gen:api`).
