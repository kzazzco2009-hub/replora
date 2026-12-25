import type { Page } from "@playwright/test";
import { steps, type Seed } from "./flow";
import type { Locale } from "./messages";

export interface Screen {
  id: string;
  /** Signed out screens run without the shared user's session. */
  auth: "in" | "out";
  /** The path after `/<locale>`. */
  path: (seed: Seed) => string;
  /** Moves a multi-step screen to the state to capture, after `path` has loaded. */
  prepare?: (page: Page, locale: Locale) => Promise<void>;
  /** The built-in 404 has no app layout: no `dir` and no `data-theme` to wait for. */
  bare?: true;
}

/** Every screen under src/app, one entry each. Add a screen here and both the screenshots and the axe checks pick it up. */
export const screens: Screen[] = [
  { id: "welcome", auth: "out", path: () => "/welcome" },
  { id: "privacy", auth: "out", path: () => "/privacy" },
  { id: "terms", auth: "out", path: () => "/terms" },
  { id: "sign-in", auth: "out", path: () => "/sign-in" },
  { id: "sign-up", auth: "out", path: () => "/sign-up" },
  { id: "verify-email", auth: "out", path: () => "/verify-email" },
  { id: "forgot-password", auth: "out", path: () => "/forgot-password" },
  { id: "reset-password", auth: "out", path: () => "/reset-password" },
  { id: "mfa", auth: "out", path: () => "/mfa" },
  { id: "invite-accept", auth: "out", path: () => "/invite" },
  { id: "not-found", auth: "in", path: () => "/no-such-page", bare: true },
  { id: "home", auth: "in", path: () => "" },
  { id: "files", auth: "in", path: () => "/files" },
  { id: "new-run-upload", auth: "in", path: () => "/new-run" },
  {
    id: "new-run-files",
    auth: "in",
    path: () => "/new-run",
    prepare: (page, locale) => steps(page, locale).upload(),
  },
  {
    id: "new-run-describe",
    auth: "in",
    path: () => "/new-run",
    prepare: async (page, locale) => {
      const go = steps(page, locale);
      await go.upload();
      await go.describe();
    },
  },
  {
    id: "new-run-draft",
    auth: "in",
    path: () => "/new-run",
    prepare: async (page, locale) => {
      const go = steps(page, locale);
      await go.upload();
      await go.describe();
      await go.draft();
    },
  },
  { id: "run-review", auth: "in", path: (s) => `/runs/${s.review}/review` },
  { id: "run-progress", auth: "in", path: (s) => `/runs/${s.finished}` },
  { id: "run-results", auth: "in", path: (s) => `/runs/${s.finished}/results` },
  { id: "runs", auth: "in", path: () => "/runs" },
  { id: "workflows", auth: "in", path: () => "/workflows" },
  {
    id: "workflow-detail",
    auth: "in",
    path: (s) => `/workflows/${s.workflow}`,
  },
  { id: "settings", auth: "in", path: () => "/settings" },
  { id: "settings-security", auth: "in", path: () => "/settings/security" },
  { id: "settings-members", auth: "in", path: () => "/settings/members" },
  { id: "settings-data", auth: "in", path: () => "/settings/data" },
  {
    id: "settings-delete-account",
    auth: "in",
    path: () => "/settings/delete-account",
  },
];
