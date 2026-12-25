import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { operatorFacts } from "./src/lib/legal-operator";

/**
 * The browser calls the API on this app's own origin, so cookies and CSRF work without CORS.
 * Read at build time (P19.1): a production build stops when it does not know the backend.
 */
export function apiRewrites(
  nodeEnv: string | undefined,
  backendOrigin: string | undefined,
) {
  if (nodeEnv === "production" && !backendOrigin) {
    throw new Error("Set BACKEND_ORIGIN in the hosting environment (P19.1).");
  }
  const origin = backendOrigin || "http://localhost:8000";
  return [{ source: "/api/:path*", destination: `${origin}/api/:path*` }];
}

// A production build stops here when an operator fact is missing.
operatorFacts();

/**
 * Static security headers (S-66, S-80). The proxy replaces this CSP on pages
 * with the nonce policy (S-61); it stays on what the proxy does not match.
 */
export function securityHeaders(nodeEnv: string | undefined) {
  const headers = [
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
  if (nodeEnv === "production") {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    });
  }
  return headers;
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders(process.env.NODE_ENV) },
    ];
  },
  async rewrites() {
    return apiRewrites(process.env.NODE_ENV, process.env.BACKEND_ORIGIN);
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
