import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AcceptInvitationForm } from "../../src/components/features/auth/accept-invitation-form";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { server } from "../msw/server";

const replace = vi.fn();
let searchParams = new URLSearchParams("token=inv-token-123");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParams,
  useParams: () => ({ locale: "en" }),
}));

const ME_RESPONSE = {
  id: "01937a5e-7f00-7000-8000-000000000601",
  email: "sara@example.com",
  display_name: "Sara",
  locale: "en",
  theme: "system",
  timezone: "Africa/Cairo",
  mfa_enabled: false,
  email_verified: true,
  created_at: "2026-01-01T00:00:00Z",
  memberships: [],
};

const WORKSPACE_RESPONSE = {
  id: "01937a5e-7f00-7000-8000-000000000701",
  name: "Acme",
  role: "member",
  created_at: "2026-01-01T00:00:00Z",
};

function problem(status: number, code: string, retryAfter?: string) {
  return HttpResponse.json(
    {
      type: "about:blank",
      title: code,
      status,
      code,
      correlation_id: "corr-9",
      detail: "internal detail",
    },
    { status, headers: retryAfter ? { "Retry-After": retryAfter } : {} },
  );
}

beforeEach(() => {
  replace.mockClear();
  searchParams = new URLSearchParams("token=inv-token-123");
  document.cookie = "replora_csrf=test-token";
  server.use(http.get("/api/v1/auth/me", () => HttpResponse.json(ME_RESPONSE)));
});

function renderForm(dir: "ltr" | "rtl") {
  const messages = dir === "rtl" ? ar : en;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <div dir={dir}>
      <NextIntlClientProvider
        locale={dir === "rtl" ? "ar" : "en"}
        messages={messages}
      >
        <QueryClientProvider client={client}>
          <AcceptInvitationForm />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>,
  );
}

const SIGN_IN_WITH_RETURN_TO =
  "/en/sign-in?returnTo=%2Fen%2Finvite%3Ftoken%3Dinv-token-123";

describe.each(["ltr", "rtl"] as const)(
  "AcceptInvitationForm (dir=%s)",
  (dir) => {
    const messages = dir === "rtl" ? ar : en;
    const i = messages.invitations;

    it("shows the confirm card and accepts the invitation", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          HttpResponse.json(WORKSPACE_RESPONSE, { status: 200 }),
        ),
      );
      renderForm(dir);

      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/en"));
    });

    it("treats an already-a-member 200 the same as a new join", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          HttpResponse.json(WORKSPACE_RESPONSE, { status: 200 }),
        ),
      );
      renderForm(dir);

      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/en"));
    });

    it("strips the token from the URL once read, keeping it usable", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          HttpResponse.json(WORKSPACE_RESPONSE, { status: 200 }),
        ),
      );
      renderForm(dir);

      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith("/en/invite", {
          scroll: false,
        }),
      );

      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/en"));
    });

    it("shows the missing-token message without calling the API", async () => {
      searchParams = new URLSearchParams();
      renderForm(dir);

      expect(await screen.findByText(i.acceptMissingToken)).toBeTruthy();
      expect(screen.queryByRole("button", { name: i.acceptSubmit })).toBeNull();
    });

    it("redirects to sign-in, preserving the token, when not signed in", async () => {
      server.use(
        http.get("/api/v1/auth/me", () => problem(401, "UNAUTHENTICATED")),
      );
      renderForm(dir);

      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith(SIGN_IN_WITH_RETURN_TO),
      );
    });

    it("redirects to sign-in on a 401 from the accept call itself", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          problem(401, "UNAUTHENTICATED"),
        ),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith(SIGN_IN_WITH_RETURN_TO),
      );
    });

    it("maps a 403 PERMISSION_DENIED to the wrong-email message, never the detail", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          problem(403, "PERMISSION_DENIED"),
        ),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      expect(await screen.findByText(i.acceptWrongEmail)).toBeTruthy();
      expect(screen.queryByText("internal detail")).toBeNull();
    });

    it("maps a 400 TOKEN_INVALID to its mapped message, never the detail", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          problem(400, "TOKEN_INVALID"),
        ),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      expect(
        await screen.findByText(messages.errors.problem.TOKEN_INVALID),
      ).toBeTruthy();
      expect(screen.queryByText("internal detail")).toBeNull();
    });

    it("shows a form-level 422 message, never the detail", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          HttpResponse.json(
            {
              type: "about:blank",
              title: "Validation failed",
              status: 422,
              code: "VALIDATION_FAILED",
              correlation_id: "corr-9",
              detail: "internal detail",
              errors: [{ path: "body", code: "STRING_TYPE", params: {} }],
            },
            { status: 422 },
          ),
        ),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      expect(
        await screen.findByText(messages.errors.validation.STRING_TYPE),
      ).toBeTruthy();
      expect(screen.queryByText("internal detail")).toBeNull();
    });

    it("shows a retry-after message for a 429, never the detail", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          problem(429, "RATE_LIMITED", "30"),
        ),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      expect(
        await screen.findByText(
          i.acceptRateLimitedSeconds.replace("{seconds}", "30"),
        ),
      ).toBeTruthy();
      expect(screen.queryByText("internal detail")).toBeNull();
    });

    it("shows the not-available-yet message for a 501 stub", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () =>
          problem(501, "NOT_IMPLEMENTED"),
        ),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      expect(
        await screen.findByText(messages.errors.problem.NOT_IMPLEMENTED),
      ).toBeTruthy();
    });

    it("shows a generic network error with a retry button when accept never reaches the server", async () => {
      server.use(
        http.post("/api/v1/invitations/accept", () => HttpResponse.error()),
      );
      renderForm(dir);
      fireEvent.click(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      );

      expect(await screen.findByText(messages.errors.network)).toBeTruthy();
      expect(
        await screen.findByRole("button", { name: i.acceptSubmit }),
      ).toBeTruthy();
    });

    it("shows an error with a retry button when /auth/me fails for a reason other than UNAUTHENTICATED, without redirecting", async () => {
      server.use(
        http.get("/api/v1/auth/me", () => problem(500, "INTERNAL_ERROR")),
      );
      renderForm(dir);

      expect(
        await screen.findByText(messages.errors.problem.INTERNAL_ERROR),
      ).toBeTruthy();
      expect(
        screen.getByRole("button", { name: messages.errorView.retry }),
      ).toBeTruthy();
      expect(replace).not.toHaveBeenCalledWith(SIGN_IN_WITH_RETURN_TO);
    });

    it("shows a generic network error with a retry button when /auth/me never reaches the server", async () => {
      server.use(http.get("/api/v1/auth/me", () => HttpResponse.error()));
      renderForm(dir);

      expect(await screen.findByText(messages.errors.network)).toBeTruthy();
      expect(
        screen.getByRole("button", { name: messages.errorView.retry }),
      ).toBeTruthy();
      expect(replace).not.toHaveBeenCalledWith(SIGN_IN_WITH_RETURN_TO);
    });
  },
);
