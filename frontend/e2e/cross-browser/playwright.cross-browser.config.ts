import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";
import { authStatePath } from "../support/run-dir";

/** The golden flow, the keyboard checks and axe on the key screens. */
const grep =
  /golden-flow\.spec|keyboard\.spec|axe: (sign-in|home|new-run-describe|run-review|run-progress|run-results) /;

/**
 * `pnpm e2e:browsers`: Firefox and WebKit (P17.7), kept out of the default `pnpm test:e2e` run,
 * which stays Chromium only.
 */
export default defineConfig({
  ...base,
  testDir: path.resolve(import.meta.dirname, ".."),
  // The first visit of a route compiles it in `next dev`.
  expect: { timeout: 15_000 },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...(["firefox", "webkit"] as const).map((browserName) => ({
      name: browserName,
      testMatch: /(golden-flow|keyboard|a11y)\.spec\.ts/,
      grep,
      dependencies: ["setup"],
      use: { browserName, storageState: authStatePath() },
    })),
  ],
});
