# Phase 13 design: saved workflows, replay and schema drift (backend, B13)

Status: **proposed** (Developer A, 2026-12-05). Frontend review on the PR. Covers P13.1–P13.3 and T13.1–T13.3; P13.4 and T13.4 are the frontend's.

## What already exists on `main`
- Every route of `api_contract.md` §8 and `RunFromWorkflow` on `POST /runs`, as 501 stubs, with their schemas. The contract is frozen (P8.7).
- Tables `workflows` (with `latest_version`, `deleted_at`) and `workflow_versions` (unique `(workflow_id, version)`); `runs.workflow_version_id`.
- `WorkflowDefinition.workflow_id` / `workflow_version` (a saved version has both, a draft neither). Each `InputContract` keeps the expected `columns`; both planners fill them.
- `start_replay` (P3.7): checks new files against a version's inputs and starts the run in `NEEDS_REVIEW` with `INPUT_COLUMNS_MISSING` (or `INPUT_TYPE_MISMATCH`) issues, else `AWAITING_APPROVAL`.
- Error codes `DRAFT_INVALID`, `BASE_VERSION_STALE`, `INPUT_COLUMNS_MISSING`; permissions `WORKFLOWS_READ` and `WORKFLOWS_SAVE`.

**So Phase 13 needs no contract change.** Route docstrings stay as they are, so `openapi.json` stays byte-identical.

## The flow
1. **Save** a valid draft: `POST /workflows {name, draft_id}` → workflow with version 1.
2. **Check** new files: `POST /workflows/{id}/replay-check {file_ids}` → `{compatible, drift[]}` against the latest version.
3. **Replay**: `POST /runs {workflow_id, version, file_ids}`.
   - No drift: `AWAITING_APPROVAL`, approved like any run (S-11).
   - Drift: `NEEDS_REVIEW` with `INPUT_COLUMNS_MISSING` issues (`params: {input, missing}`). These issues have no `options`, so `resolve` can't answer them; the user maps columns instead (step 4) and may cancel this run (`NEEDS_REVIEW` cancels at once).
4. **Map**: `POST /workflows/{id}/versions {base_version, mapping}` → version n+1, then a new run from it (step 3), which needs a new approval (P13.3).

## Decisions
1. **Save (P13.1).** The draft must pass `checked()`; otherwise 422 `DRAFT_INVALID` with the issues, as `POST /runs` does. Version 1's definition is the draft's, plus `workflow_id` and `workflow_version: 1`, so its `plan_hash` differs from the draft's. Later edits to the draft don't touch the version. Audit: `workflow.created`.
2. **Versions are immutable.** No route changes a version. A new version exists only through step 4, so "editing" (T13.1) means a mapping.
3. **List** (`?q`, cursor, `limit`): newest first; `q` is a case-insensitive "name contains". **Get** adds `versions[]`, oldest first. Deleted workflows are left out.
4. **Delete** is soft (`deleted_at`). After it, every route answers 404 for that workflow, including a run from it. Past runs keep their pinned definition (`runs.definition`). Audit: `workflow.deleted`.
5. **Files to inputs.** `file_ids[i]` feeds `inputs[i]`, as for drafts. A different count is 422 `VALIDATION_FAILED` at `body.file_ids` (`INVALID`, `params: {expected}`). A file that isn't ready: as for drafts.
6. **replay-check** compares with the **latest** version. For each input with missing columns: `expected_columns` (the contract's), `found_columns` (the file's, from `file_facts`), and one suggestion per missing column. A suggestion is first a column with the same normalized name (case, spaces, `_` and `-` ignored), else the closest by `difflib` (cutoff 0.6), never a column already expected, each found column used once. Extra columns are fine. `compatible` is "no drift".
7. **A run from a workflow** may use any version, not only the latest (it's pinned). The row keeps `workflow_version_id`, the file ids and the definition; `draft_id` is null. The idempotency rules and the 30 runs per hour limit are the same as for a draft. Audit: `run.created`.
8. **A mapping makes a new version (P13.3).**
   - `base_version` must be `latest_version`, else 409 `BASE_VERSION_STALE`. Two concurrent saves of the same version: the unique index stops the second, also 409 `BASE_VERSION_STALE`.
   - `mapping` is `{input: {expected: found}}`. An unknown input, an expected column the input doesn't have, an empty mapping, or two expected columns mapped to one found column is 422 (`INVALID` at `body.mapping.<input>[.<column>]`).
   - **How:** for each mapped input, a `map_columns` node (`source` = found, `target` = expected) is inserted after each node the input feeds, on that node's tabular output; the edges and workflow outputs that read that output now read the new node. So every later step still sees the expected names and its parameters don't change. The input's `columns` become the found names.
   - The new definition must pass the validator (422 `DRAFT_INVALID` otherwise). New `plan_hash`, so a new approval. Audit: `workflow.version_created`.
   - Node id: `map_<input>_v<n>`, unique across versions.
9. **Rate limits:** saving and mapping count against the existing per-user drafts limit (30 per hour).

## Tests (TDD, red first)
- T13.1: saving gives version 1; a mapping gives version 2; version 1's definition and `plan_hash` are unchanged after it.
- T13.2: a replay on files with the same columns (in another order, with extra columns) goes to `AWAITING_APPROVAL`, runs and gives the same report hash as the first run.
- T13.3: a replay with a renamed column is `NEEDS_REVIEW` with `INPUT_COLUMNS_MISSING`; replay-check suggests the rename; mapping makes version 2, whose run needs a new approval and succeeds.
- Also: 404 after delete; stale base 409; 422 cases; permissions (a viewer can read and check, not save); workspace isolation.

## PRs (each ≤ 400 lines, from `main`, none merged before G8 and G12)
1. This design.
2. Save, list, get, get version, delete (P13.1, T13.1 first half).
3. replay-check with suggestions.
4. Run from a workflow (P13.2, T13.2, T13.3 first half).
5. Mapping → new version (P13.3, T13.1 second half, T13.3 second half).
