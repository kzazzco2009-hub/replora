import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DescribeStep } from "../../src/components/features/describe/describe-step";
import { NewRunWizard } from "../../src/components/features/new-run/new-run-wizard";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { setScenario } from "../msw/scenarios";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

vi.mock("next/navigation", () => import("./live-search-params"));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let restorePolyfills: () => void;
beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
  window.history.replaceState(null, "", "/en/new-run");
});
afterEach(() => restorePolyfills());

const locales = [
  { locale: "en", dir: "ltr", messages: en },
  { locale: "ar", dir: "rtl", messages: ar },
] as const;

function wrap(
  node: React.ReactNode,
  { locale, dir, messages }: (typeof locales)[number],
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <div dir={dir}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={client}>{node}</QueryClientProvider>
      </NextIntlClientProvider>
    </div>,
  );
}

/** A keyboard or screen-reader user must land on the new step, not on <body> (P11 F-08, F-14). */
describe.each(locales)("new run steps (dir=$dir)", (setup) => {
  const { messages } = setup;

  // An ltr isolate puts the period to the right of the digit, which Arabic reads as ".1".
  it("leaves the step numbers in the line's direction", async () => {
    setScenario("files_complete", "ready");
    wrap(<NewRunWizard wsId="ws-1" />, setup);
    const steps = await screen.findByRole("list", {
      name: messages.newRunWizard.stepsLabel,
    });
    expect(
      [...steps.querySelectorAll("li:not([aria-hidden])")].map(
        (item) => item.textContent,
      ),
    ).toEqual([
      `1. ${messages.newRunWizard.stepUpload}`,
      `2. ${messages.newRunWizard.stepDescribe}`,
    ]);
    expect(steps.querySelector('bdi, [dir="ltr"]')).toBeNull();
  });

  it("titles each step, keeps the first load unfocused and moves focus to the new title", async () => {
    setScenario("files_complete", "ready");
    wrap(<NewRunWizard wsId="ws-1" />, setup);
    const upload = await screen.findByRole("heading", {
      level: 1,
      name: messages.upload.heading,
    });
    expect(document.activeElement).toBe(document.body);

    const input = document.querySelector('input[type="file"]')!;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array(10)], "a.csv", { type: "text/csv" })],
      },
    });
    const next = screen.getByRole("button", {
      name: messages.newRunWizard.next,
    });
    await waitFor(() => expect(next.hasAttribute("disabled")).toBe(false));
    fireEvent.click(next);

    const describeTitle = await screen.findByRole("heading", {
      level: 1,
      name: messages.newRunWizard.stepDescribe,
    });
    expect(upload.isConnected).toBe(false);
    expect(document.activeElement).toBe(describeTitle);
  });

  it("moves focus to the draft heading when the draft is created", async () => {
    setScenario("drafts_create", "ok");
    const files = [
      { id: "file-orders", displayName: "orders.csv" },
      { id: "file-payments", displayName: "payments.csv" },
    ];
    wrap(<DescribeStep wsId="ws-1" files={files} onBack={vi.fn()} />, setup);
    const template = messages.templates.reconcile;
    fireEvent.click(
      await screen.findByRole("radio", { name: new RegExp(template.title) }),
    );
    for (const [index, file] of files.entries()) {
      fireEvent.click(
        screen.getByLabelText(template.inputs[`${index}` as "0" | "1"]),
      );
      fireEvent.click(screen.getByRole("option", { name: file.displayName }));
    }
    fireEvent.click(
      screen.getByRole("button", { name: messages.describe.createDraft }),
    );
    const heading = await screen.findByRole("heading", {
      name: messages.describe.draftCreatedHeading,
    });
    expect(document.activeElement).toBe(heading);
  });
});
