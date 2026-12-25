import { describe, expect, it } from "vitest";
import nextConfig, { apiRewrites, securityHeaders } from "../../next.config";

describe("securityHeaders (S-66, S-80)", () => {
  const expected = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    {
      key: "Content-Security-Policy",
      value: "default-src 'none'; frame-ancestors 'none'",
    },
  ];

  it("sets the static headers outside production, with no HSTS", () => {
    expect(securityHeaders("development")).toEqual(expected);
  });

  it("adds HSTS only in production", () => {
    expect(securityHeaders("production")).toEqual([
      ...expected,
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      },
    ]);
  });

  it("does not announce the framework", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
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

  it("proxies to BACKEND_ORIGIN in production (P19.1)", () => {
    expect(apiRewrites("production", "https://api.example.test")).toEqual([
      {
        source: "/api/:path*",
        destination: "https://api.example.test/api/:path*",
      },
    ]);
  });

  it("stops a production build that does not know the backend", () => {
    expect(() => apiRewrites("production", undefined)).toThrow(
      "BACKEND_ORIGIN",
    );
    expect(() => apiRewrites("production", "")).toThrow("BACKEND_ORIGIN");
  });
});
