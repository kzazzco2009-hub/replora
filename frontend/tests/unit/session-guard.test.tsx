import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionGuard } from "../../src/components/shell/session-guard";
import { refreshSession } from "../../src/lib/api/session";
import { server } from "../msw/server";

const replace = vi.fn();
let pathname = "/en/runs";
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
  useSearchParams: () => searchParams,
  useParams: () => ({ locale: "en" }),
}));

function renderGuard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const clearSpy = vi.spyOn(client, "clear");
  render(
    <QueryClientProvider client={client}>
      <SessionGuard />
    </QueryClientProvider>,
  );
  return clearSpy;
}

function mockRefresh(status: number) {
  server.use(
    http.post("/api/v1/auth/refresh", () =>
      status === 0
        ? HttpResponse.error()
        : HttpResponse.json(
            {
              type: "about:blank",
              title: "x",
              status,
              code: status === 401 ? "UNAUTHENTICATED" : "RATE_LIMITED",
            },
            { status },
          ),
    ),
  );
}

beforeEach(() => {
  replace.mockClear();
  pathname = "/en/runs";
  searchParams = new URLSearchParams();
  document.cookie = "replora_csrf=test-token";
});

describe("SessionGuard", () => {
  it("clears the cache and redirects to sign-in with a safe return-to on a definitively expired session", async () => {
    pathname = "/en/runs";
    searchParams = new URLSearchParams("tab=all");
    const clearSpy = renderGuard();
    mockRefresh(401);

    await refreshSession();

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        "/en/sign-in?returnTo=%2Fen%2Fruns%3Ftab%3Dall&sessionExpired=1",
      ),
    );
    expect(clearSpy).toHaveBeenCalled();
  });

  it.each([500, 429])(
    "does not redirect on a %d from refresh",
    async (status) => {
      renderGuard();
      mockRefresh(status);

      await refreshSession();

      expect(replace).not.toHaveBeenCalled();
    },
  );

  it("does not redirect on a network error from refresh", async () => {
    renderGuard();
    mockRefresh(0);

    await refreshSession();

    expect(replace).not.toHaveBeenCalled();
  });

  it("does not redirect, or loop, when already on an auth page", async () => {
    pathname = "/en/sign-in";
    const clearSpy = renderGuard();
    mockRefresh(401);

    await refreshSession();

    expect(replace).not.toHaveBeenCalled();
    expect(clearSpy).not.toHaveBeenCalled();
  });

  it("never produces an open redirect, even from a crafted path", async () => {
    pathname = "//evil.com";
    const clearSpy = renderGuard();
    mockRefresh(401);

    await refreshSession();

    expect(replace).not.toHaveBeenCalled();
    expect(clearSpy).not.toHaveBeenCalled();
  });
});
