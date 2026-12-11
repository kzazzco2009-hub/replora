import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { ForgotPasswordForm } from "../../src/components/features/auth/forgot-password-form";
import { MfaForm } from "../../src/components/features/auth/mfa-form";
import { ResetPasswordForm } from "../../src/components/features/auth/reset-password-form";
import { SignInForm } from "../../src/components/features/auth/sign-in-form";
import { SignUpForm } from "../../src/components/features/auth/sign-up-form";
import { server } from "../msw/server";

vi.mock("@/i18n/routing", () => ({
  Link: ({ href, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ locale: "en" }),
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=t-1"),
}));

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});
afterEach(() => vi.unstubAllGlobals());

function show(
  Form: ComponentType,
  locale: "en" | "ar" = "en",
  messages: typeof en = en,
) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <QueryClientProvider client={client}>
        <Form />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return () => fireEvent.submit(document.querySelector("form")!);
}

const forms = [
  ["sign in", SignInForm, ["email", "password"]],
  ["sign up", SignUpForm, ["email", "display_name", "password"]],
  ["forgot password", ForgotPasswordForm, ["email"]],
  ["reset password", ResetPasswordForm, ["password"]],
] as const;

const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const messageOf = (input: HTMLInputElement) =>
  document.getElementById(input.getAttribute("aria-describedby") ?? "")
    ?.textContent;

describe.each([
  ["en", en],
  ["ar", ar],
] as const)("app-side field checks (%s)", (locale, messages) => {
  const { MISSING, INVALID_EMAIL } = messages.errors.validation;

  it.each(forms)(
    "%s: names each empty field, focuses the first, sends nothing",
    async (_name, Form, names) => {
      const sent = vi.fn();
      server.use(http.post("/api/v1/auth/*", () => void sent()));
      const submit = show(Form, locale, messages);
      expect(document.querySelector("form")!.noValidate).toBe(true);
      submit();

      for (const name of names) {
        expect(field(name).getAttribute("aria-invalid")).toBe("true");
        expect(messageOf(field(name))).toBe(MISSING);
      }
      await waitFor(() => expect(document.activeElement).toBe(field(names[0])));
      expect(sent).not.toHaveBeenCalled();
    },
  );

  it.each(forms.filter(([, , names]) => names[0] === "email"))(
    "%s: names a malformed address",
    (_name, Form) => {
      const submit = show(Form, locale, messages);
      fireEvent.change(field("email"), { target: { value: "not-an-email" } });
      submit();

      expect(messageOf(field("email"))).toBe(INVALID_EMAIL);
    },
  );
});

describe("focus when a frame runs before the error renders", () => {
  const refused = () =>
    server.use(
      http.post("/api/v1/auth/*", () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "Too many requests",
            status: 429,
            code: "RATE_LIMITED",
          },
          { status: 429 },
        ),
      ),
    );

  it.each([
    ["forgot password", ForgotPasswordForm, "Email", "a@example.com"],
    ["reset password", ResetPasswordForm, "New password", "long enough pass"],
    ["MFA", MfaForm, "Verification code", "123456"],
  ] as const)("%s focuses its alert", async (_name, Form, label, value) => {
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
      frame(0),
    );
    refused();
    const submit = show(Form);
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    submit();

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("alert").parentElement,
      ),
    );
  });
});
