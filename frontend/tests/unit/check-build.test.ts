// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkBuild } from "../../scripts/check-build";

let root: string;

function write(file: string, text: string) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
}

const chunk = ".next/static/chunks/app.js";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "check-build-"));
  write(chunk, 'const css="mask-image-linear-gradient";fetch("/api/v1/me")');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("checkBuild", () => {
  it("passes a clean build", () => {
    expect(checkBuild(root, {})).toEqual([]);
  });

  it("fails when there is no build to check", () => {
    expect(checkBuild(path.join(root, "nowhere"), {})).toEqual([
      "no build found: run `pnpm build` first",
    ]);
  });

  // Built from parts, so the secret scanner does not read them as real.
  it.each([
    ["//# sourceMappingURL=app.js.map", "source map reference"],
    [`"${["sk", "or", "v1", "0".repeat(24)].join("-")}"`, "API key"],
    ['{role:"service_role"}', "service-role key"],
    [`"${["sb", "secret", "0".repeat(24)].join("_")}"`, "service-role key"],
    [["-----BEGIN RSA", "PRIVATE KEY-----"].join(" "), "private key"],
    ["process.env.OPENROUTER_API_KEY", "server secret name"],
    ["process.env.WORKER_SECRET", "server secret name"],
    ['fetch("http://localhost:8000/api")', "local URL"],
    ['new WebSocket("ws://127.0.0.1:3000")', "local URL"],
    ['register("/mockServiceWorker.js")', "mock handlers"],
    ["Download the React DevTools for", "React development build"],
  ])("flags %s", (text, label) => {
    write(chunk, text);
    expect(checkBuild(root, {})).toEqual([`${chunk}: ${label}`]);
  });

  it("allows the Supabase publishable key", () => {
    const key = ["sb", "publishable", "0".repeat(24)].join("_");
    write(chunk, `const k="${key}"`);
    expect(checkBuild(root, {})).toEqual([]);
  });

  it.each([".next/static/chunks/app.js.map", "public/vendor.js.map"])(
    "flags a shipped source map: %s",
    (file) => {
      write(file, "{}");
      expect(checkBuild(root, {})).toEqual([`${file}: source map`]);
    },
  );

  it.each([
    ".next/server/app/en.html",
    ".next/server/app/en.rsc",
    ".next/server/app/sitemap.xml.body",
    "public/robots.txt",
  ])("reads what a browser can get: %s", (file) => {
    write(file, "http://localhost:3000");
    expect(checkBuild(root, {})).toEqual([`${file}: local URL`]);
  });

  it("ignores server code, which the browser never gets", () => {
    write(".next/server/chunks/ssr.js", "http://localhost:8000");
    expect(checkBuild(root, {})).toEqual([]);
  });

  it("flags the value of a server variable without printing it", () => {
    const value = "not-a-real-value-123";
    write(chunk, `const t="${value}"`);

    const problems = checkBuild(root, { MAIL_TOKEN: value });
    expect(problems).toEqual([`${chunk}: value of MAIL_TOKEN`]);
    expect(problems.join()).not.toContain(value);
  });

  it("allows public variables and values too short to mean anything", () => {
    write(chunk, 'const flag="public-value-1234",short="abc"');
    expect(
      checkBuild(root, {
        NEXT_PUBLIC_KEY: "public-value-1234",
        MFA_KEY: "abc",
      }),
    ).toEqual([]);
  });
});
