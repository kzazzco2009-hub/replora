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

## How it works

- `playwright.config.ts` creates a temp folder, migrates a new DB there, and starts the API (log in `api.log`), the worker and `pnpm dev`.
- `auth.setup.ts` creates the run's one shared user through the UI (the verification link is read from the API log, see `support/mail.ts`) and saves its session; specs reuse it.
- Register is limited to 3 per hour per IP, so keep sign-ups to that one setup test; `support/rate-limits.ts` clears the limits in the run's DB.
- One worker only: one SQLite DB and one shared user.

## Screenshot matrix (P11.1)

```
pnpm e2e:shots       # not part of pnpm test:e2e
```

Visits every screen in `e2e/support/screens.ts` at 390, 820 and 1440 px, light and dark, `en` and `ar` (12 shots per screen) and writes `e2e-shots/<screen>__<width>__<theme>__<locale>.png` plus `<screen>__sheet.png`, a contact sheet per screen (a grid page rendered by Playwright, nothing extra to install). `e2e-shots/` is git-ignored.

- Add a screen: add one entry to the `screens` array. The screenshots and the accessibility specs both use it.
- Theme: set the way the app reads it, `localStorage.theme` (next-themes) and the `theme` cookie; `data-theme` is asserted. Animations are off through `reducedMotion: "reduce"`.
- Signed-out screens run without the shared user's session. Data states come from two seeded runs (one waiting for approval, one finished).
