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
