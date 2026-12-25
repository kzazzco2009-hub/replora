# Frontend security review (P17.5)

Reviewed 2026-12-12 on `main` `4c034de`. Scope: the frontend-relevant items of `docs/security.md` (S‑60…S‑66, S‑80…S‑84) and the per-phase exit checklist. This is Claude's review of code and tests, not a penetration test. Nothing was fixed in this job.

Status: **pass** (control exists and a test or file proves it), **gap** (missing or unproven), **n/a** (not frontend code). Sizes: XS under 1 hour (about 20 lines), S half a day, M one or two days.

## Items

| Item | Status | Evidence | Note |
|---|---|---|---|
| S‑60 XSS | pass | `eslint.config.mjs:25-28` (`react/no-danger` on custom components too, `no-eval`, `no-new-func`, `innerHTML` and `insertAdjacentHTML` bans); `tests/unit/lint-xss.test.ts`; `e2e/xss.spec.ts` (`<img onerror>` in a file name and in cells, en and ar); no `dangerouslySetInnerHTML` in `src` | The only `style={{}}` with a value that is not a constant is the upload progress width (`file-row.tsx`, a rounded number). |
| S‑61 CSP | pass, one doc gap | `src/lib/csp.ts` (nonce, `strict-dynamic`, `worker-src 'self'`, `'unsafe-eval'` in development only, `STORAGE_ORIGIN` validated); `src/proxy.ts`; `tests/unit/csp.test.ts`, `proxy.test.ts`; `e2e/csp.spec.ts` (sign-in and the main pages load under it, an inline handler is blocked and reported) | `style-src 'unsafe-inline'` is the accepted exception recorded in `docs/security.md`. `docs/frontend/security.md` S‑61 still says `style-src 'self' 'nonce-…'` (gap G1). |
| S‑62 open redirect | pass | `src/lib/safe-return-to.ts`; `tests/unit/safe-return-to.test.ts` (also dot segments); `src/proxy.ts:56` validates before it sets `returnTo`; `e2e/return-to.spec.ts` | |
| S‑63 no tokens in JS | pass, one test gap | `e2e/storage-security.spec.ts`: auth cookies HttpOnly, `SameSite=Lax`, no JWT-, email- or password-shaped value in storage, key allowlist. Only `localStorage`/`sessionStorage` writers in `src`: `lib/format.ts`, `lib/onboarding.ts`, `settings/page.tsx`, `lib/wizard-state.ts` | The wizard writes `replora.new-run.<wsId>` (ids only, no secret) to `sessionStorage`. It is not in the allowlist, and the spec never opens the wizard, so it passes by omission (gap G2). The saved-run key from #388 is gone from `src` (#428). |
| S‑64 client checks are UX | pass | `src/lib/use-can.ts` with `tests/unit/use-can.test.tsx` and `viewer-actions.test.tsx` (#430: a viewer is not offered what the API refuses); every limit and permission message is keyed by error code, `error-messages-parity.test.ts`; `src/proxy.ts` says in its comment that it only checks cookie presence | The API's own enforcement is the backend's T5.9. |
| S‑65 direct upload | pass | `src/lib/api/upload.ts:122` passes `intent.upload.url` and `:74` does `xhr.open("PUT", url)` with the API's headers; no user input reaches the URL; `tests/unit/upload.test.tsx`. Downloads: `src/lib/safe-download-url.ts` (same-origin `/api/` or http(s), no spaces or backslashes) used by results and "your data"; `results-shell.test.tsx`, `settings-export.test.tsx` | `safe-download-url.ts` has no unit test of its own (gap G3). |
| S‑66 clickjacking, MIME sniffing | pass | `next.config.ts` `securityHeaders` (nosniff, `Referrer-Policy: strict-origin-when-cross-origin`, `default-src 'none'; frame-ancestors 'none'` fallback); the proxy CSP has `frame-ancestors 'none'`; `tests/unit/next-config.test.ts`; `e2e/csp.spec.ts` checks the page headers and that `robots.txt`, `sitemap.xml` and a 404 cannot be framed or sniffed | No `X-Frame-Options` on pages; `frame-ancestors` covers every current browser (not a gap). |
| S‑80 security headers | pass | CSP as S‑61; `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` in production only (`next-config.test.ts`; `csp.spec.ts` asserts it with `E2E_PRODUCTION`); `Permissions-Policy: camera=(), microphone=(), geolocation=()`; `Cross-Origin-Opener-Policy: same-origin` (`csp.spec.ts`); `poweredByHeader: false` | `Permissions-Policy` is checked in the unit test only, not on a served page. No `Cross-Origin-Resource-Policy` on pages: S‑80 does not list it. |
| S‑81 environment separation | n/a (hosting) | Nothing in the repo: preview deployments pointing to staging only, and Vercel deployment protection, are hosting settings | Needs a manual check, logged, at T19.4 (gap G4). `.env.example` holds no real value. |
| S‑82 TLS | pass for the frontend part | HSTS as S‑80 | HTTPS-only, TLS 1.2 minimum and `Secure` cookies belong to hosting and the backend (T19.4). |
| S‑83 monitoring and alerting | gap | `src/app/global-error.tsx` and `src/app/[locale]/error.tsx` exist and show a correlation id (`ui/error-state.tsx`), but nothing reports a client error: no error-tracking SDK in `package.json` | T19.7. Gap G5. |
| S‑84 no debug in production | pass, one CI gap | `tokens-preview/page.tsx:6` answers 404 in production; no `productionBrowserSourceMaps` in `next.config.ts` (source maps are off); no `msw` import in `src` (mocks live in `tests/`) | The build-output check (source maps, `sk-`, `service_role`, mock handlers) is **#418, ready for review, not on `main`**. Until it merges, S‑01, S‑74 and S‑84 have no automatic check (gap G6). |

## Per-phase exit checklist

| Item | Status | Evidence |
|---|---|---|
| All S‑items of the phase implemented and verified | see the table above | G1…G6 |
| `pnpm audit` and gitleaks | pass | `pnpm audit` and `pnpm audit --prod` on `main`: no known vulnerabilities (2026-12-12; `cross-spawn` is 7.1.2). CI: `pnpm audit --audit-level=high` in the Frontend job, and a gitleaks job (`ci.yml:57`, `gitleaks git --redact --exit-code 1 .`). `pnpm install --frozen-lockfile` in CI |
| semgrep | gap | Run by hand at P17.5 (`docs/security.md`, frontend: 0 findings on 107 files). It is not in CI, so a new finding is not caught (G7). pip-audit and bandit are backend |
| No `dangerouslySetInnerHTML`, `eval` or unsafe `href` with user data | pass | lint rules of S‑60; every `href` with an id is built from a route plus `encodeURIComponent` |
| New API calls only through the generated client, CSRF included | pass | `src/lib/api/client.ts`, `csrf.ts`; the one raw `XMLHttpRequest` is the signed-URL PUT (S‑65) |
| New data rendered as text, redirects validated | pass | S‑60 and S‑62 |
| New endpoint, input bounds, table, RLS | n/a | backend items |
| The reviewer confirmed the PR's security impact | process | `.github/pull_request_template.md` has a "Security impact" section; no tool checks that it was read |

## Gaps

| Id | Gap | Size | Fix |
|---|---|---|---|
| G1 | `docs/frontend/security.md` S‑61 still shows `style-src 'self' 'nonce-…'` | XS | Change the text to `'unsafe-inline'` and point to the accepted exception in `docs/security.md` |
| G2 | The storage allowlist (S‑63) does not know the wizard's `sessionStorage` key, and the spec never opens the wizard | XS | Allow the `replora.new-run.` prefix (ids only) and open `/new-run` with a file in the spec |
| G3 | `safe-download-url.ts` has no unit test | XS | A table test: `javascript:`, `data:`, `//host`, backslash, space, other origin, `/api/…`, `https://…` |
| G4 | Environment separation for previews (S‑81) is not verifiable from the repo | XS to check, by hand | Developer A confirms the Vercel settings and logs it at T19.4 |
| G5 | No client error reporting (S‑83) | M | An error-tracking SDK with PII scrubbing and a `connect-src` entry in the CSP; both error boundaries report the correlation id |
| G6 | No build-output check on `main` (S‑01, S‑74, S‑84) | S | Merge #418 (already written) |
| G7 | semgrep is not in CI | S | A CI job running `p/typescript`, `p/react`, `p/nextjs`, `p/secrets` on `frontend`, as at P17.5 |
| G8 | The header and CSP specs (`csp.spec.ts`, `storage-security.spec.ts`) run only locally; CI runs unit tests only | M | Part of the e2e-in-CI work (P18); until then the unit tests (`csp`, `next-config`, `proxy`) are the automatic check |

Also noticed, outside the items asked for: `docs/frontend/security.md` S‑F2 says delete account needs a typed confirmation; the page asks for the password instead (`settings/delete-account`, `settings-delete-account.test.tsx`). The password is the stronger check, so the text, not the code, should change (XS).

## Gaps re-checked (2026-12-25, `8c5a7df8`)

- **Closed:** G1 (the S‑61 text says `'unsafe-inline'`), G2 (`storage-security.spec.ts` opens the wizard with a file), G3 (`safe-download-url.test.ts`), G6 (#418, `check:build` in CI), G7 (the "Semgrep (frontend)" CI job), G8 (`browsers.yml` runs the header and storage specs in three engines), and the S‑F2 text (account password).
- **Open, need production:** G4 (S‑81, T19.4) and G5 (S‑83, T19.7).
- **New since the review:** pages read the API on the server (`src/lib/api/server.ts`): GET only, to `BACKEND_ORIGIN`, with the access cookie alone, uncached, and only for a full page load. An id from the URL reaches a path only if it is a UUID (`run-queries.test.ts`, `server-get.test.ts`).
