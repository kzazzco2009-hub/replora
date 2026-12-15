import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";
import { authStatePath } from "../support/run-dir";

const root = path.resolve(import.meta.dirname, "../..");
const servers = [base.webServer ?? []].flat();

/** The whole default suite in Chromium, Firefox and WebKit (T17.7); run it through `run-full.ts`. */
export default defineConfig({
  ...base,
  testDir: path.join(root, "e2e"),
  expect: { timeout: 15_000 },
  webServer: servers.map((server) => ({ cwd: root, ...server })),
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...(["chromium", "firefox", "webkit"] as const).map((browserName) => ({
      name: browserName,
      testMatch: /.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { browserName, storageState: authStatePath() },
    })),
  ],
});
