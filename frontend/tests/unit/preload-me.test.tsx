// @vitest-environment node
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PreloadMe } from "../../src/components/shell/preload-me";

const link =
  '<link rel="preload" href="/api/v1/auth/me" as="fetch" crossorigin=""/>';

describe("PreloadMe", () => {
  it("asks for the account in the server's HTML", () => {
    expect(renderToString(<PreloadMe />)).toContain(link);
  });

  // A client navigation already has `me`: an unused preload could answer a later refetch.
  it("asks for nothing in the browser", () => {
    vi.stubGlobal("window", {});
    expect(renderToString(<PreloadMe />)).toBe("");
    vi.unstubAllGlobals();
  });
});
