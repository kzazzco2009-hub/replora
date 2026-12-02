import { describe, expect, it } from "vitest";
import { apiRewrites, securityHeaders } from "../../next.config";

describe("securityHeaders (S-66, S-80)", () => {
  it("sets the static headers outside production, with no HSTS", () => {
    const headers = securityHeaders("development");
    expect(headers).toEqual([
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    ]);
  });

  it("adds HSTS only in production", () => {
    const headers = securityHeaders("production");
    expect(headers).toContainEqual({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    });
    expect(headers).toHaveLength(6);
  });
});

describe("apiRewrites", () => {
  it("proxies /api/* to the default backend origin in development", () => {
    expect(apiRewrites("development", undefined)).toEqual([
      {
        source: "/api/:path*",
        destination: "http://localhost:8000/api/:path*",
      },
    ]);
  });

  it("proxies to BACKEND_ORIGIN when set in development", () => {
    expect(apiRewrites("development", "http://backend:9000")).toEqual([
      { source: "/api/:path*", destination: "http://backend:9000/api/:path*" },
    ]);
  });

  it("has no rewrite in production", () => {
    expect(apiRewrites("production", undefined)).toEqual([]);
  });
});
