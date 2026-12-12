# P17.5 / T17.5: OWASP ZAP baseline scan (localhost)

**Date:** 2026-12-06. **Tree:** `main` `b7c4400`. **Scope:** the whole app on localhost, set up as the e2e suite does: the backend with `uv run python -m app.dev` on a fresh SQLite database, and the frontend with `pnpm dev` (`BACKEND_ORIGIN=http://localhost:8000`). G17 is "complete on localhost", and the API part was already scanned in #323 (`zap-api-scan.py`, 0 FAIL).

**Command:** `docker run --rm -v <out>:/zap/wrk ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000/en -m 3 -I -r zap-baseline.html -J zap-baseline.json -w zap-baseline.md` (passive scan, 3-minute spider, unauthenticated).

## Result: 0 FAIL, 14 WARN, 54 PASS. **No High-risk alert.**

| Risk | Alert | Where | Verdict |
|---|---|---|---|
| **Medium** | CSP header not set [10038] | every page (`/`, `/en`, `/ar/sign-in`, …) | **Real gap: S‑61 is not implemented.** The frontend sets no CSP anywhere (no `Content-Security-Policy` in the code). S‑61 asks for a nonce-based CSP in the Next.js proxy. Frontend track (G9). |
| **Medium** | Missing anti-clickjacking header [10020] | every page | **Real gap: S‑66 (frontend part).** `frame-ancestors 'none'` comes with the CSP above. Frontend track. |
| Low | `X-Content-Type-Options` missing [10021] | every page | S‑66: the API already sends `nosniff` (#323), the pages don't. Frontend track. |
| Low | Permissions-Policy, COOP, COEP, CORP missing [10063, 90004] | every page | S‑80, verified at T19.4. CORP was deferred to P19.4 in #323. |
| Low | `X-Powered-By: Next.js` [10037] | every page | Frontend: `poweredByHeader: false` in `next.config.ts`. |
| Low | Cookie without `HttpOnly` [10010] | `NEXT_LOCALE` | **Accepted:** next-intl's locale cookie holds only `ar`/`en` and must be readable by the client (S‑63 allows locale client-side). |
| Low | Dangerous JS functions (`eval`) [10110], Unix timestamp [10096] | `/_next/static/chunks/…turbopack…` | **Dev server only:** Turbopack development bundles. To confirm on a production build. |
| Info | User-controllable attribute [10031] | `/en/sign-in?returnTo=%2Fen` | The `returnTo` value is reflected in an attribute. S‑62 (relative same-origin paths only) is the control; T9.6 should cover `//evil`, `https:`, `javascript:` and backslashes. Frontend track. |
| Info | Suspicious comments, cacheability, content type, modern web app [10027, 10049, 10019, 10109] | static chunks, redirects | No action. |

## Conclusion
- T17.5's ZAP criterion ("no high findings") is met. With #323 (semgrep and bandit: no high; dependency audit: no known critical CVEs), every T17.5 criterion is met **literally**.
- **But T17.5 should not be ticked yet:** both Medium alerts are security.md controls the frontend has not built (S‑61 CSP, S‑66 clickjacking and `nosniff`). Tick T17.5 after they land and this scan is re-run on that tree with the Mediums gone.
- Limits: unauthenticated and passive (a baseline scan). It ran on the dev server, so the production build's headers and bundles need a re-check at P19.4 / T19.4.

## Re-scan after S‑61 and S‑66 (2026-12-08, `main` `d96c2b5`, production build)

**Setup:** the same command as above, against a **production build** this time (`pnpm build && pnpm start`, `BACKEND_ORIGIN=http://localhost:8000`) and `app.dev` on a fresh SQLite database. `main`'s production build fails its typecheck on `e2e/wizard.spec.ts:34` (the `Seed.workflow` clash between #354 and #346, a test file only), so that one line was fixed **locally and not committed** (`workflow: ""`) to let the build run. No app code differs from `main`.

### Result: **0 High**, 4 Medium, 3 Low, 5 Informational

| Risk | Alert | Where | Verdict |
|---|---|---|---|
| Medium | CSP: `style-src 'unsafe-inline'` [10055] | pages, plus `robots.txt` and `sitemap.xml` | **Accepted** (S‑61, 2026-12-08): Radix and Floating UI position elements with inline `style`; scripts stay nonce-only. |
| Medium | CSP: Wildcard Directive [10055] | pages: only `worker-src` not set | `worker-src` falls back to `script-src`, which is nonce-only with `'strict-dynamic'`. **Hardening (frontend, optional):** add `worker-src 'self'`. |
| Medium | CSP: `script-src 'unsafe-inline'`, no fallback for `form-action`/`base-uri` [10055] | `robots.txt`, `sitemap.xml` only | These get the static fallback header `frame-ancestors 'none'` from `next.config.ts` (the proxy sets the full CSP on pages only). They are plain-text files, so no script runs. **Hardening (frontend, optional):** make the fallback `default-src 'none'; frame-ancestors 'none'`. |
| Low | Cookie without `HttpOnly` [10010] | `NEXT_LOCALE` | Accepted, as in the first scan (S‑63 allows locale client-side). |
| Low | COEP, CORP missing [90004] | pages | S‑80, at P19.4 / T19.4, as before. |
| Info | Content-Type missing, cacheability, modern web app, user-controllable attribute [10019, 10049, 10109, 10031] | redirects, static | No action. `returnTo` is S‑62 (T9.6 met). |

**Gone since the first scan:** "CSP header not set" (S‑61) and "Missing anti-clickjacking header" (S‑66), both Medium; `X-Content-Type-Options` missing; `X-Powered-By`. The Turbopack `eval` alert was a dev-server artifact: none on the production build.

### The other T17.5 checks, re-run on the same tree
- `pnpm audit --prod` and `pnpm audit --audit-level=high`: no known vulnerabilities. `pip-audit -r <uv export>`: no known vulnerabilities.
- semgrep (Docker, `--metrics=off`, `--severity ERROR`): backend `p/python p/fastapi p/secrets p/bandit` on 242 files, **0**; frontend `p/typescript p/react p/nextjs p/secrets` on 145 files, **0**.

### Conclusion
- **T17.5 is met:** ZAP has no High; semgrep and the bandit rules have no high finding; the dependency audits show no known CVE.
- **P17.5 stays open for one frontend item:** S‑63 ("no tokens in JS") lists an E2E check as its verification, and none exists yet (no e2e or unit test reads `localStorage`/`sessionStorage` or the cookie flags). The frontend adds it; then P17.5 and P17.6 close (no critical or high finding is open; the accepted residual risks are in the table above).

