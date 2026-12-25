# End-to-end tests (Playwright)

Run the real app against the real backend (no MSW): `next dev`, the API and the job worker, on a fresh temporary SQLite DB per run.

## Prerequisites

- [uv](https://docs.astral.sh/uv/) on PATH (the backend is started with `uv run`, from `../backend`).
- Browsers, once: `pnpm exec playwright install chromium` (on Linux add `--with-deps`).
- Ports 3000 and 8000 free: stop `pnpm dev` and the API first.

## Run

```
pnpm test:e2e        # or: pnpm test:e2e:ui
```

`E2E_PRODUCTION=1 pnpm test:e2e` runs against `pnpm build` and `next start` instead of `next dev`, with the same `/api` rewrite as the live site. Use it for what differs in production, such as the CSP (`csp.spec.ts`).

`E2E_DATABASE_URL` points the backend at another database (for example PostgreSQL) instead of the temporary SQLite one. Unset, nothing changes.

**Keep one run under 15 minutes.** The shared user's access token ends then; the first spec after that refreshes the session, and the next one replays the old refresh token, which signs the user out for the rest of the run. On a slower database, use `--shard=1/3`, `2/3` and `3/3`, one after another.

`E2E_RUN_DIR` (an existing folder) keeps the run's files, such as the saved session and `api.log`, out of the system's temp folder, for a PC that empties it.

## Firefox and WebKit (P17.7)

```
pnpm exec playwright install --with-deps firefox webkit   # once
pnpm e2e:browsers                                          # not part of pnpm test:e2e
```

Runs the golden flow (`en`, `ar`), all of `keyboard.spec.ts` and `a11y.spec.ts` on the six key screens in each engine (`cross-browser/playwright.cross-browser.config.ts`). The rest of the suite runs in Chromium only, so this is not yet the "full suite" of T17.7. Playwright's WebKit on Linux is close to Safari but is not Safari or iOS.

## Open the app from a forwarded port (Codespaces)

Run `uv run python -m app.dev` in `backend/` (once it is up, `uv run python -m app.seed` adds the demo user) and `pnpm dev` in `frontend/`.
Open port 3000's `https://<name>-3000.app.github.dev` link from the Ports tab, keep it private and click Continue once; port 8000 is not needed (`/api` is proxied).
Sign in stays greyed out if the page's JavaScript did not start: look for `Blocked cross-origin request` in the `pnpm dev` terminal and errors in the browser console.

## How it works

- `playwright.config.ts` creates a temp folder and starts `uv run python -m app.dev` (migrates a new DB there, then runs the worker and the API; log in `api.log`) and `pnpm dev`.
- `auth.setup.ts` seeds the run's one shared user with `uv run python -m app.seed` (the demo user), signs them in through the UI and saves the session; specs reuse it.
- Mail links (verify, reset, invite) are read from the API log, see `support/mail.ts`. Register is limited to 3 per hour per IP (the seed uses one), so `support/rate-limits.ts` clears the limits in the run's DB.
- One worker only: one SQLite DB and one shared user.

## Screenshot matrix (P11.1)

```
pnpm e2e:shots       # not part of pnpm test:e2e
```

Visits every screen in `e2e/support/screens.ts` at 390, 820 and 1440 px, light and dark, `en` and `ar` (12 shots per screen) and writes `e2e-shots/<screen>__<width>__<theme>__<locale>.png` plus `<screen>__sheet.png`, a contact sheet per screen (a grid page rendered by Playwright, nothing extra to install). `e2e-shots/` is git-ignored.

- Add a screen: add one entry to the `screens` array. The screenshots and the accessibility specs both use it.
- Theme: set the way the app reads it, `localStorage.theme` (next-themes) and the `theme` cookie; `data-theme` is asserted. Animations are off through `reducedMotion: "reduce"`.
- Signed-out screens run without the shared user's session. Data states come from two seeded runs (one waiting for approval, one finished) and one saved workflow.

## Accessibility checks (P11.4)

Part of `pnpm test:e2e`, over the same `screens.ts` list:

- `a11y.spec.ts`: axe-core (WCAG 2.1 A and AA) on every screen, `en` and `ar`, light and dark, 390 and 1440 px. Serious and critical violations fail with the rule id and the nodes.
- `keyboard.spec.ts`: the first Tab of each screen reaches the skip link or the nav, and the whole golden flow runs with Tab, Shift+Tab, Enter, Space, Escape and the arrow keys, checking a visible `:focus-visible` outline at each stop.
- `reduced-motion.spec.ts`: with `prefers-reduced-motion: reduce`, no animation or transition longer than 0.01 s is running.

Known problems are listed in a typed `KNOWN_ISSUES` array at the top of the spec (rule or check, screen, a note). A listed case must still fail in exactly that way, so fixing it turns the test red until the entry is removed; anything not listed fails.

Not covered: `error.tsx` and `global-error.tsx` (no safe way to trigger them) and the dev-only `tokens-preview` page.
