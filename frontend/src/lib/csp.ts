/**
 * S-61: a Content-Security-Policy with a fresh nonce, built per request by the
 * proxy. `dev` adds `'unsafe-eval'`, which React needs outside production.
 */
export function createCsp(dev: boolean, storageOrigin: string) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Radix and Floating UI position with style attributes, which a nonce cannot allow.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    ["connect-src 'self'", storageOrigin].filter(Boolean).join(" "),
    "worker-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
  return { nonce, policy };
}

/** `STORAGE_ORIGIN`: empty (uploads are same-origin) or one origin, where uploads go. */
export function parseStorageOrigin(value = ""): string {
  if (value && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/.test(value)) {
    throw new Error(
      `STORAGE_ORIGIN must be an origin like https://host, got "${value}"`,
    );
  }
  return value;
}
