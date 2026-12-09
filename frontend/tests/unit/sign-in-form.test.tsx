import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { Suspense, use, useState, type ComponentProps } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignInForm } from "../../src/components/features/auth/sign-in-form";
import messages from "../../messages/en.json";
import { server } from "../msw/server";
import { setScenario } from "../msw/scenarios";

const replace = vi.fn();
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParams,
  useParams: () => ({ locale: "en" }),
}));
vi.mock("@/i18n/routing", () => ({
  Link: ({ href, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));

function formTree(dir: "ltr" | "rtl" = "ltr") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <div dir={dir}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={client}>
          <SignInForm />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>
  );
}

const renderForm = (dir?: "ltr" | "rtl") => render(formTree(dir));

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "salma@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "correct-password" },
  });
}
function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}
beforeEach(() => {
  replace.mockClear();
  searchParams = new URLSearchParams();
  document.cookie = "replora_csrf=test-token";
});

describe.each(["ltr", "rtl"] as const)("SignInForm (dir=%s)", (dir) => {
  it("has accessible names for the email and password fields", () => {
    renderForm(dir);

    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
  });

  it("shows a form alert as an icon plus text, with role=alert", async () => {
    setScenario("auth_login", "invalid_credentials");
    renderForm(dir);
    fillCredentials();
    submit();

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("doesn't match our records");
      expect(alert.querySelector("svg")).not.toBeNull();
    });
  });

  it("shows a session-expired notice as role=status, icon plus text", () => {
    searchParams = new URLSearchParams("sessionExpired=1");
    renderForm(dir);

    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("Your session has ended");
    expect(notice.querySelector("svg")).not.toBeNull();
  });

  it("shows an account-deleted notice as role=status, icon plus text", () => {
    searchParams = new URLSearchParams("accountDeleted=1");
    renderForm(dir);

    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("scheduled for deletion");
    expect(notice.querySelector("svg")).not.toBeNull();
  });

  it("never renders an arbitrary sessionExpired query value", () => {
    searchParams = new URLSearchParams(
      `sessionExpired=${encodeURIComponent("<script>evil</script>")}`,
    );
    renderForm(dir);

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("evil", { exact: false })).toBeNull();
  });

  it("shows a generic network error when the request never reaches the server", async () => {
    server.use(http.post("/api/v1/auth/login", () => HttpResponse.error()));
    renderForm(dir);
    fillCredentials();
    submit();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Can't reach the server",
      );
    });
  });
});

describe("SignInForm behavior", () => {
  it("shows the expired-challenge message when sent back from the MFA step", () => {
    searchParams = new URLSearchParams("challengeExpired=1");
    renderForm();

    expect(screen.getByRole("alert").textContent).toContain(
      "This sign-in attempt has expired",
    );
  });

  it.each([
    ["returnTo=%2Fen%2Fdashboard", "/en/dashboard"],
    ["returnTo=https://evil.com", "/en"],
    ["", "/en"],
  ])(
    "redirects to %s -> %s after a successful sign-in",
    async (qs, expected) => {
      searchParams = new URLSearchParams(qs);
      renderForm();
      fillCredentials();
      submit();

      await waitFor(() => expect(replace).toHaveBeenCalledWith(expected));
    },
  );

  it("navigates to the MFA step on mfa_required, keeping returnTo", async () => {
    searchParams = new URLSearchParams("returnTo=%2Fen%2Fdashboard");
    setScenario("auth_login", "mfa_required");
    renderForm();
    fillCredentials();
    submit();

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        "/en/mfa?returnTo=%2Fen%2Fdashboard",
      ),
    );
  });

  it.each([
    ["invalid_credentials", "doesn't match our records"],
    ["rate_limited", "Too many attempts"],
  ])("shows %s as a form alert", async (scenario, text) => {
    setScenario("auth_login", scenario);
    renderForm();
    fillCredentials();
    submit();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(text),
    );
  });

  it("puts a 422 field error on the invalid input, linked by aria-describedby", async () => {
    server.use(
      http.post("/api/v1/auth/login", () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "Validation failed",
            status: 422,
            code: "VALIDATION_FAILED",
            errors: [{ path: "body.email", code: "INVALID_EMAIL", params: {} }],
          },
          { status: 422 },
        ),
      ),
    );
    renderForm();
    fillCredentials();
    submit();

    await waitFor(() => {
      expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe(
        "true",
      );
    });
  });

  it("focuses the alert even when a frame runs before it renders", async () => {
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
      frame(0),
    );
    setScenario("auth_login", "invalid_credentials");
    renderForm();
    fillCredentials();
    submit();

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(document.activeElement).toBe(alert.parentElement);
    });
    vi.unstubAllGlobals();
  });

  it("disables the submit button while pending, so a second click does nothing", async () => {
    let calls = 0;
    server.use(
      http.post("/api/v1/auth/login", async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return HttpResponse.json({ mfa_required: true }, { status: 200 });
      }),
    );
    renderForm();
    fillCredentials();
    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "Sign in",
    });
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    fireEvent.click(button);

    await waitFor(() => expect(calls).toBe(1));
  });
});

describe("SignInForm before React loads", () => {
  it("cannot be submitted, and could never put values in the URL", () => {
    const page = new DOMParser().parseFromString(
      renderToString(formTree()),
      "text/html",
    );

    expect(page.querySelector("button")?.disabled).toBe(true);
    expect(page.querySelector("form")?.method).toBe("post");
  });

  it("sends what is in the fields, even text React never saw typed", async () => {
    let sent: unknown;
    server.use(
      http.post("/api/v1/auth/login", async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ mfa_required: true });
      }),
    );
    renderForm();
    screen.getByLabelText<HTMLInputElement>("Email").value = "a@example.com";
    screen.getByLabelText<HTMLInputElement>("Password").value = "typed early";
    submit();

    await waitFor(() =>
      expect(sent).toEqual({
        email: "a@example.com",
        password: "typed early",
      }),
    );
  });
});

describe("SignInForm after success", () => {
  it("stays pending while the next page loads", async () => {
    const never = new Promise<never>(() => {});
    let navigate = () => {};
    function NextPage() {
      const [loading, setLoading] = useState(false);
      navigate = () => setLoading(true);
      if (loading) use(never);
      return null;
    }
    replace.mockImplementationOnce(() => navigate());
    render(
      <>
        {formTree()}
        <Suspense>
          <NextPage />
        </Suspense>
      </>,
    );
    fillCredentials();
    submit();
    await waitFor(() => expect(replace).toHaveBeenCalled());

    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: messages.auth.signIn.submitPending,
    });
    expect(button.disabled).toBe(true);
  });
});
