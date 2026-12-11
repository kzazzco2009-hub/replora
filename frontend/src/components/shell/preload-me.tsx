"use client";

import { preload } from "react-dom";

/**
 * Starts `GET /auth/me` with the HTML, beside the JavaScript download, so `useMe`'s first fetch
 * picks up that response. Server render only: a client navigation must not leave an unused
 * response behind for a later refetch to read.
 */
export function PreloadMe() {
  if (typeof window === "undefined") {
    preload("/api/v1/auth/me", { as: "fetch", crossOrigin: "anonymous" });
  }
  return null;
}
