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

- `playwright.config.ts` creates a temp folder and starts `uv run python -m app.dev` (migrates a new DB there, then runs the worker and the API; log in `api.log`) and `pnpm dev`.
- `auth.setup.ts` seeds the run's one shared user with `uv run python -m app.seed` (the demo user), signs them in through the UI and saves the session; specs reuse it.
- Mail links (verify, reset, invite) are read from the API log, see `support/mail.ts`. Register is limited to 3 per hour per IP (the seed uses one), so `support/rate-limits.ts` clears the limits in the run's DB.
- One worker only: one SQLite DB and one shared user.
