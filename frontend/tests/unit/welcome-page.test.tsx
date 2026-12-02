import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import WelcomePage from "../../src/app/[locale]/(public)/welcome/page";
import messages from "../../messages/en.json";

vi.mock("@/i18n/routing", () => ({
  Link: ({ href, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <WelcomePage />
    </NextIntlClientProvider>,
  );
}

describe("WelcomePage", () => {
  it("renders the heading and links to sign-up and sign-in", () => {
    renderPage();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Turn repetitive file work into a few approved clicks",
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Create a free account" })
        .getAttribute("href"),
    ).toBe("/sign-up");
    expect(
      screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
    ).toBe("/sign-in");
  });

  it("lists the three how-it-works steps", () => {
    renderPage();

    expect(screen.getByText("Describe the task")).toBeTruthy();
    expect(screen.getByText("Review and approve")).toBeTruthy();
    expect(screen.getByText("Get traceable results")).toBeTruthy();
  });
});
