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
