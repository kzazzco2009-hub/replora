import { execFileSync } from "node:child_process";
import { backendDir, backendEnv } from "./run-dir";

/** The demo user that `app.seed` creates (backend/app/seed.py). */
export const demo = {
  email: "demo@example.com",
  password: "replora demo passphrase",
};

/** Seeds the run's DB with the verified demo user, their workspace and the sample files. */
export function seedDemoUser(): void {
  execFileSync("uv", ["run", "python", "-m", "app.seed"], {
    cwd: backendDir,
    env: { ...process.env, ...backendEnv() },
    stdio: "pipe",
  });
}
