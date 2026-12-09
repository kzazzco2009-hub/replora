import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import PrivacyPage from "../../src/app/[locale]/(public)/privacy/page";
import TermsPage from "../../src/app/[locale]/(public)/terms/page";
import enMessages from "../../messages/en.json";
import arMessages from "../../messages/ar.json";

const DRAFT_TAG = "[DRAFT - needs legal review]";
const EN_VERSION = "Version 1.0, effective Dec 15, 2026";
const AR_VERSION = `الإصدار 1.0، ساري من ${new Intl.DateTimeFormat("ar", {
  dateStyle: "medium",
  numberingSystem: "latn",
}).format(new Date(2026, 11, 15))}`;

function renderPage(
  Page: () => React.JSX.Element,
  locale: "en" | "ar",
  messages: typeof enMessages,
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Page />
    </NextIntlClientProvider>,
  );
}

describe.each([
  {
    locale: "en" as const,
    messages: enMessages,
    title: "Privacy policy",
    versionLine: EN_VERSION,
  },
  {
    locale: "ar" as const,
    messages: arMessages,
    title: "سياسة الخصوصية",
    versionLine: AR_VERSION,
  },
])("PrivacyPage ($locale)", ({ locale, messages, title, versionLine }) => {
  it("renders the title and a draft notice", () => {
    renderPage(PrivacyPage, locale, messages);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(screen.getByRole("note").textContent).toContain(DRAFT_TAG);
  });

  it("shows the version and the effective date in the locale", () => {
    renderPage(PrivacyPage, locale, messages);
    expect(screen.getByRole("article").textContent).toContain(versionLine);
  });

  it("fills the operator facts and leaves no placeholder", () => {
    renderPage(PrivacyPage, locale, messages);
    const text = screen.getByRole("article").textContent ?? "";
    expect(text).toContain("Example Operator");
    expect(text).toContain("legal@example.invalid");
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it("marks every legal paragraph with the draft tag", () => {
    renderPage(PrivacyPage, locale, messages);
    const paragraphs = Array.from(
      document.querySelectorAll("article section p"),
    );
    expect(paragraphs.length).toBeGreaterThan(5);
    for (const paragraph of paragraphs) {
      expect(paragraph.textContent).toContain(DRAFT_TAG);
    }
  });
});

describe.each([
  {
    locale: "en" as const,
    messages: enMessages,
    title: "Terms of use",
    versionLine: EN_VERSION,
  },
  {
    locale: "ar" as const,
    messages: arMessages,
    title: "شروط الاستخدام",
    versionLine: AR_VERSION,
  },
])("TermsPage ($locale)", ({ locale, messages, title, versionLine }) => {
  it("renders the title and a draft notice", () => {
    renderPage(TermsPage, locale, messages);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(screen.getByRole("note").textContent).toContain(DRAFT_TAG);
  });

  it("shows the version and the effective date in the locale", () => {
    renderPage(TermsPage, locale, messages);
    expect(screen.getByRole("article").textContent).toContain(versionLine);
  });

  it("marks every legal paragraph with the draft tag", () => {
    renderPage(TermsPage, locale, messages);
    const paragraphs = Array.from(
      document.querySelectorAll("article section p"),
    );
    expect(paragraphs.length).toBeGreaterThan(5);
    for (const paragraph of paragraphs) {
      expect(paragraph.textContent).toContain(DRAFT_TAG);
    }
  });
});
