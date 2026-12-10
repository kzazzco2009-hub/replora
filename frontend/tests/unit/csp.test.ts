// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { createCsp, parseStorageOrigin } from "../../src/lib/csp";
import proxy from "../../src/proxy";

const directive = (policy: string, name: string) =>
  policy.split("; ").find((part) => part.startsWith(`${name} `));

describe("createCsp (S-61)", () => {
  it("puts the nonce in script-src, a new one on every call", () => {
    const first = createCsp(false, "");
    const second = createCsp(false, "");
    expect(directive(first.policy, "script-src")).toBe(
      `script-src 'self' 'nonce-${first.nonce}' 'strict-dynamic'`,
    );
    expect(second.nonce).not.toBe(first.nonce);
  });

  it("sets the other directives, with inline styles only in style-src", () => {
    const { policy } = createCsp(false, "");
    expect(policy.split("; ")).toEqual(
      expect.arrayContaining([
        "default-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ]),
    );
    expect(directive(policy, "script-src")).not.toMatch(/unsafe/);
  });

  it("allows eval only in development", () => {
    expect(createCsp(true, "").policy).toContain("'unsafe-eval'");
    expect(createCsp(false, "").policy).not.toContain("'unsafe-eval'");
  });

  it("adds the storage origin to connect-src only when set", () => {
    const { policy } = createCsp(false, "https://x.supabase.co");
    expect(directive(policy, "connect-src")).toBe(
      "connect-src 'self' https://x.supabase.co",
    );
  });
});

describe("parseStorageOrigin", () => {
  it.each([undefined, ""])("is empty for %s", (value) => {
    expect(parseStorageOrigin(value)).toBe("");
  });

  it.each(["https://x.supabase.co", "http://localhost:54321"])(
    "accepts %s",
    (value) => {
      expect(parseStorageOrigin(value)).toBe(value);
    },
  );

  it.each([
    "x.supabase.co",
    "https://x.supabase.co/",
    "https://x.supabase.co/storage/v1",
    "https://*.supabase.co",
    "https://a.com https://b.com",
    "https://a.com; script-src *",
    "'unsafe-inline'",
  ])("refuses %s", (value) => {
    expect(() => parseStorageOrigin(value)).toThrow("STORAGE_ORIGIN");
  });
});

describe("proxy CSP", () => {
  const get = (path: string, cookie = "replora_access=a") =>
    proxy(
      new NextRequest(new URL(path, "http://localhost:3000"), {
        headers: { cookie },
      }),
    );

  it("sends the policy to the browser and, with the nonce, to the render", () => {
    const { headers } = get("/en/runs");
    const policy = headers.get("content-security-policy");
    const nonce = headers.get("x-middleware-request-x-nonce");
    expect(policy).toContain(`'nonce-${nonce}'`);
    expect(policy).toContain("worker-src 'self'");
    expect(headers.get("x-middleware-request-content-security-policy")).toBe(
      policy,
    );
  });

  it.each(["/", "/en/runs"])("also covers a redirect from %s", (path) => {
    const response = get(path, "");
    expect(response.status).toBe(307);
    expect(response.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
  });
});
