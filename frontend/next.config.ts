import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Dev-only proxy so same-origin cookies/CSRF work without CORS.
 * The production rewrite is P19.1 (Vercel).
 */
export function apiRewrites(
  nodeEnv: string | undefined,
  backendOrigin: string | undefined,
) {
  if (nodeEnv !== "development") {
    return [];
  }
  const origin = backendOrigin ?? "http://localhost:8000";
  return [{ source: "/api/:path*", destination: `${origin}/api/:path*` }];
}

/**
 * Static security headers (S-66, S-80). The nonce-based CSP that replaces
 * the `frame-ancestors`-only policy is S-61 / T19.4, a later PR that also
 * touches `proxy.ts`.
 */
export function securityHeaders(nodeEnv: string | undefined) {
  const headers = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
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
  async rewrites() {
    return apiRewrites(process.env.NODE_ENV, process.env.BACKEND_ORIGIN);
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders(process.env.NODE_ENV) },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
