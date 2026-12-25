# Replora — Frontend Testing Plan

**A phase is not finished until every test in its section passes** and the evidence (command plus result) is logged in `session_log.md`.

## 0. Tooling and conventions

| Layer | Tool | Command |
|---|---|---|
| Unit and component | Vitest + Testing Library (jsdom) | `pnpm test` |
| API mocking | MSW (fixtures from `contracts/fixtures`) | — |
| Contract types | the generated client must type-check against `contracts/openapi.json` | `pnpm gen:api && pnpm typecheck` |
| E2E | Playwright | `pnpm e2e` |
| Accessibility | @axe-core/playwright | in the E2E run |
| Performance | Lighthouse CI | `pnpm lhci` |
| Visual regression | Playwright screenshots | `pnpm e2e --project=visual` |
| Security | `pnpm audit`, ESLint security rules, gitleaks | CI |

**Playwright projects:**

| Project | Viewport | Device |
|---|---|---|
| `laptop` | 1440×900 | Chromium |
| `tablet` | 820×1180 | iPad, WebKit |
| `phone` | 390×844 | iPhone (WebKit) or Pixel (Chromium) |
| `firefox` | 1440×900 | Firefox (from P17.7) |

Each project runs in `ar` and `en` and in `light` and `dark`, through the test parameters `locale` and `colorScheme`.

**Coverage gate:** `src/lib/**` and `src/components/**` ≥ 80 % lines.
**Rule:** for every bug, write a failing test that reproduces it first, then fix it.
**Naming:** `<component>.test.tsx` next to the component. E2E specs go in `tests/e2e/<flow>.spec.ts`.

### Non-functional targets owned by the frontend

| ID | Target |
|---|---|
| NFR‑4 | Lighthouse (mobile): Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95 |
| NFR‑5 | Core Web Vitals: LCP < 2.5 s, CLS < 0.05, INP < 200 ms |
| NFR‑6 | Zero serious or critical axe violations on all screens × 2 languages × 2 themes |
| NFR‑8 | Initial JS for an authenticated page < 200 KB gzip |
| NFR‑11 | Last 2 versions of Chrome, Edge, Firefox and Safari; iOS Safari 17+; Android Chrome |
| NFR‑14 | ESLint clean, components ≤ ~150 lines as guidance, no circular imports |

---

## F0 — Foundation
- [x] T0.2 The home page renders (Vitest smoke) and `pnpm build` succeeds. *(`pnpm test home`, `pnpm build`; also ticked in `docs/testing.md`)*
- [x] T0.3 CI is green on a no-op PR. CI fails on an intentional lint or type error (prove the gate works, then revert). *(proven in real CI, session 2 of `session_log.md` here; also ticked in `docs/testing.md`)*
- [x] T0.5 gitleaks blocks a commit that contains a fake secret. *(`session_log_archive.md`; also ticked in `docs/testing.md`)*
- [x] T0.F1 The error boundary renders the `correlation_id` from a mocked 500 problem+json. *(`error-view.test.tsx`, the component both error boundaries render; run again 2026-12-25)*

## F1–F3 — Foundation UI (Phase 9)
**Unit (Vitest)**
- [x] T9.1 Every UI kit component renders, works with the keyboard and has an accessible name. Each is tested under both `dir="ltr"` and `dir="rtl"`. *(same test ticked in `docs/testing.md`)*
- [x] T9.2 The theme toggle persists. The system preference is respected. The SSR HTML has the correct theme class before hydration (no flash). *(same test ticked in `docs/testing.md`)*
- [x] T9.3 i18n: *(2026-12-24: `vitest run i18n-forms messages-parity format`, 344 passed)*
  - every key exists in both `ar.json` and `en.json` (key parity test);
  - Arabic plural forms (zero, one, two, few, many, other) render;
  - numbers and dates are formatted per locale.
- [x] T9.4 The error-code mapper has an AR and an EN message for **every** code in `contracts/error-codes.json` (parity test), and `ar.json` and `en.json` have identical key sets (CI check). *(same test ticked in `docs/testing.md`)*
- [x] T9.U1 With no `replora_csrf` cookie, the app calls `GET /auth/csrf` before the first unsafe request. The API client sends `X-CSRF-Token` on POST, PUT, PATCH and DELETE (login and register included), and never on GET. After login and logout it uses the rotated token. On a 401 it refreshes once and retries once; a second 401 redirects to sign-in. *(`api-client.test.ts`, `api-client-refresh.test.ts`, `session-guard.test.tsx`; 2026-12-24)*

**E2E (mocked API)**
- [x] T9.5 Sign up, sign in, sign out, and the MFA challenge, plus validation errors, on phone, tablet and laptop. *(`e2e/auth-sizes.spec.ts` and `e2e/mfa.spec.ts`, 3 sizes, EN and AR; 2026-12-24, production build, real backend)*
- [x] T9.6 A protected route redirects to sign-in and returns to the original URL. `returnTo=https://evil.com` and `//evil.com` are ignored. *(same test ticked in `docs/testing.md`)*
- [x] T9.7 Responsive shell: sidebar at 1440, rail at 820, bottom tabs at 390. No horizontal scroll at 320 px. *(same test ticked in `docs/testing.md`)*
- [x] T9.8 Skeletons appear during an artificial MSW delay, and the measured CLS is < 0.05. *(same test ticked in `docs/testing.md`)*
- [x] T9.9 The language switch keeps the current page and flips `dir`. Directional icons mirror. IDs, numbers and code stay LTR (`bdi`). *(same test ticked in `docs/testing.md`)*

## F4–F7 — Core flow (Phase 10)
**E2E (mocked, then against the real backend at F7)**
- [x] T10.1 The full wizard (upload, describe, review, approve, run, results) with the acceptance data shows 4 statuses: matched, different, missing on each side. It runs on phone, tablet and laptop × AR and EN × light and dark. *(`e2e/wizard.spec.ts`: the acceptance data at 3 sizes, EN and AR, light and dark; a ZIP of two tables from upload to its results, EN and AR; 15 passed, production build, real backend, 2026-12-24)*
- [x] T10.2 Upload edge cases: *(`e2e/uploads.spec.ts`, 17 passed with #521; 2026-12-24, production build, real backend)*
  - wrong type gives a per-file error;
  - oversize (`max_file_size` + 1 byte, 50 MiB today) is blocked;
  - one file more than `max_files_per_run` (an 11th file today) is blocked;
  - the limits come from a mocked `GET /limits` (change them in MSW and the UI follows);
  - a network drop mid-upload shows retry, and the retry succeeds;
  - the same file added twice (same name and size) is listed once, with a note;
  - `upload-intent` is sent without `sha256`;
  - a 413 `QUOTA_EXCEEDED` message is shown.
- [x] T10.3 Validation errors appear on the correct station in the pipeline rail and in the list fallback. *(same test ticked in `docs/testing.md`)*
- [x] T10.4 Approve: *(`run-review.test.tsx`, `describe-step.test.tsx`, `draft-params.test.tsx`; 2026-12-24)*
  - an invalid draft never reaches approval: creating its run is refused (`DRAFT_INVALID`) and the reason is shown;
  - a double click sends one request (same Idempotency-Key);
  - a 409 `PLAN_HASH_MISMATCH` asks the user to review again;
  - a PATCH returning 412 shows the reload message.
- [x] T10.5 Cancel during a run shows CANCELLED. FAILED, PARTIAL and NEEDS_REVIEW each show a distinct explanation and next action. *(same test ticked in `docs/testing.md`)*
- [x] T10.6 Results table: a 100k-row result is server-paged (100 rows per page, a page in < 1 s) and the search finds a row in it in < 1 s, with sticky header and first column, and RTL column order in Arabic (2026-12-08). *(same test ticked in `docs/testing.md`)*
- [x] T10.7 Empty states (no files, no runs, no workflows) each have a primary action. *(same test ticked in `docs/testing.md`)*
- [x] T10.8 Browser back and forward work through the wizard. A refresh mid-wizard keeps the draft. *(same test ticked in `docs/testing.md`)*
- [x] T10.9 The full suite passes against the real local backend with MSW disabled. *(same test ticked in `docs/testing.md`)*
- [x] T10.10 Dates display correctly for `Africa/Cairo` and `Asia/Riyadh` (Playwright `timezoneId`), including a DST transition. *(same test ticked in `docs/testing.md`)*
- [x] T10.11 Onboarding: a new user completes the sample run in AR and EN. Once dismissed it stays hidden, and it can be reopened from Settings → Getting started (P10.9). *(same test ticked in `docs/testing.md`)*
- [x] T10.U1 Settings: *(`settings-mfa`, `settings-invitations`, `accept-invitation-form`, `settings-delete-account`, `settings-export` tests; `e2e/members.spec.ts` (a cancelled link); expired links: backend `test_invitations_api.py`; 2026-12-24, production build, real backend)*
  - MFA enroll shows the QR and recovery codes once;
  - invitations can be sent and revoked;
  - the invite-accept page handles valid, expired and revoked tokens;
  - delete account asks for the password (S‑F2);
  - export shows progress and then a download.
- [x] T10.U2 Role-based UI: a viewer sees no upload, approve or delete actions. A direct URL shows a viewer the members page read-only, and says on the new-run page that they can't start one (the API is still the authority). *(`viewer-actions.test.tsx`, `files-delete.test.tsx`, `settings-members.test.tsx`, `e2e/members.spec.ts`; 2026-12-24, production build, real backend)*

## F8 — UX iteration and accessibility (Phase 11)
- [x] T11.1 axe: zero serious or critical violations on all screens × AR and EN × light and dark. *(2026-12-10, `main` `02c17d3`: `playwright test a11y reduced-motion`, 226 passed on a production build; 25 screens × phone and laptop × 2 themes × 2 languages, no known issues)*
- [x] T11.2 Keyboard-only run of the full wizard. The focus order is logical in both LTR and RTL. The rail is navigable with the arrow keys. *(same test ticked in `docs/testing.md`; rail arrow keys: #432, `rail-keys.test.tsx`)*
- [x] T11.3 Every token text/background pair passes WCAG AA in both themes (automated). *(2026-12-10: `vitest run contrast`, 42 passed)*
- [x] T11.4 With `reducedMotion: 'reduce'`, no non-essential animation runs and skeletons are static. *(2026-12-10: the same 226-pass run, `reduced-motion.spec.ts` on all 25 screens in English, light; skeletons use `motion-reduce:animate-none`)*
- **T11.5** Screen-reader smoke test: moved to **T19.10**, after the production tests and before go-live (decision 2026-12-25).
- [x] T11.6 Visual regression baselines are committed for the 12-shot matrix of every screen. *(same test ticked in `docs/testing.md`)*
- **T11.7** Usability sessions with people: moved to **T19.9**, before go-live (decision 2026-12-25).

## F9 — AI planner UI (Phase 12)
- [x] T12.U1 The "What will be sent to AI" disclosure matches `ai_disclosure`. The consent toggle is off by default and is sent as `share_samples`. *(`describe-ai.test.tsx`, `planner-explanation.test.tsx`; 2026-12-24, `main` `d76a253d` plus the sign-out fix: 29 unit files, 656 passed)*
- [x] T12.U2 An invalid AI draft shows validation errors (it never reaches approval as valid). AI unavailable shows the fallback to templates. *(`draft-issues.test.tsx`, `planner-explanation.test.tsx`; 2026-12-24, `main` `d76a253d` plus the sign-out fix: 29 unit files, 656 passed)*
- [x] T12.U3 `PLANNER_BUDGET_EXCEEDED` (429) shows a clear message and suggests templates. *(`describe-ai.test.tsx`; 2026-12-24, `main` `d76a253d` plus the sign-out fix: 29 unit files, 656 passed)*

## F10 — Workflows and replay (Phase 13)
- [x] T13.4 Save as workflow, view versions, run again on compatible files, and run again on drifted files (the mapping editor creates a new version and a new approval is needed). Tested on phone, tablet and laptop. *(same test ticked in `docs/testing.md`)*

## F11 — Formats UI (Phases 14–16)
- [x] T14.U1 Every `detected_type` has an icon and a label, and every warning code has AR and EN copy (parity test). *(`file-types.test.tsx`, `error-messages-parity.test.ts`; 2026-12-24, `main` `d76a253d` plus the sign-out fix: 29 unit files, 656 passed)*
- [x] T16.U1 OCR review UI: low-confidence lines are marked in words, can be compared with the page and confirmed by keyboard, and work in RTL. (No editing in v1: owner, #518.) *(`e2e/scan-review.spec.ts`, `scan-review.test.tsx`, 2026-12-24)*

## Shared — Phase 17
- [x] T17.3 Lighthouse CI meets NFR‑4, NFR‑5 and NFR‑8 on 5 key screens (home, upload, review, results, settings). *(2026-12-25, #532 `8c5a7df8`, Lighthouse run 51807167035: 8 screens × 2 languages × phone and laptop, median of 3, cold cache, no retries: phone performance 99–100, accessibility and best practices 100, LCP ≤ 0.9 s, CLS ≤ 0.009. The job fails below a target. NFR‑8: `pnpm budgets` in CI, 0 over. INP has no lab value; TBT ≤ 129 ms.)*
- [x] T17.7 The full Playwright suite is green on Chromium, WebKit and Firefox. *(2026-12-24, #491 `ca660004`: `browsers.yml` on Linux, 9 of 9 jobs green at `68c295e5` (run 51651400182, one WebKit test passed on its retry) and at the merged head `6fed77ae`)*
- [x] T17.8 The landing, privacy and terms pages exist in AR and EN, are linked from the footer and the sign-up page, and pass axe. *(2026-12-25, #539: axe clean on the three pages, EN and AR, phone and laptop, light and dark (`a11y.spec.ts`); `sign-up-form.test.tsx`, `public-layout.test.tsx`, `legal-draft-free.test.ts`; Linux pictures looked at)*
- [x] T17.F1 XSS payloads (`<img src=x onerror=alert(1)>`) in file names, column names and cell values render as text everywhere. *(`e2e/xss.spec.ts`, EN and AR, passed in Chromium, Firefox and WebKit on Linux, run 51638287702, 2026-12-24)*

## Shared — Phase 19 (production)
- [ ] T19.F1 Smoke test on the production URL: sign up, upload, run, download.
- [ ] T19.F2 The E2E suite passes on production for the phone, tablet and laptop projects × AR and EN.
- [ ] T19.F3 Headers: the CSP has a nonce and `frame-ancestors 'none'`. HSTS, nosniff and Referrer-Policy are present (grade A).
- [ ] T19.F4 Cache headers: `/_next/static/*` is `immutable`, HTML pages are not publicly cached, and fonts are self-hosted. Local check on a production build: `E2E_PRODUCTION=1 pnpm test:e2e cache-headers` (`e2e/cache-headers.spec.ts`); the production domain still needs P19.1.
