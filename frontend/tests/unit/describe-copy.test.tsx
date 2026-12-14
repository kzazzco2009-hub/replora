import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DescribeStep } from "../../src/components/features/describe/describe-step";
import { PlannerExplanation } from "../../src/components/features/describe/planner-explanation";
import type { Draft } from "../../src/lib/api/drafts";
import { setScenario } from "../msw/scenarios";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const files = [
  { id: "file-orders", displayName: "orders.csv" },
  { id: "file-payments", displayName: "payments.csv" },
];
const rawKey = /^[a-z]+\.[a-z]+/;
let restorePolyfills: () => void;

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
});
afterEach(() => {
  restorePolyfills();
  vi.restoreAllMocks();
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("describe step copy ($dir)", ({ dir, locale, messages }) => {
  const wrap = (child: React.ReactNode) => (
    <div dir={dir}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={new QueryClient()}>
          {child}
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>
  );

  it("picks the files without a React console warning (controlled Select)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(wrap(<DescribeStep wsId="ws-1" files={files} onBack={vi.fn()} />));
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
    expect([...error.mock.calls, ...warn.mock.calls]).toEqual([]);
  });

  it("shows the draft's explanation as a sentence, never a raw message key", async () => {
    setScenario("drafts_create", "ok");
    const { container } = render(
      wrap(<DescribeStep wsId="ws-1" files={files} onBack={vi.fn()} />),
    );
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
    await screen.findByRole("heading", {
      name: messages.describe.draftCreatedHeading,
    });
    const texts = [...container.querySelectorAll("p, li, h2, h3")].map(
      (node) => node.textContent ?? "",
    );
    expect(texts.filter((text) => rawKey.test(text))).toEqual([]);
  });

  it("does not show the draft's id on the created screen (P11 C-13)", async () => {
    setScenario("drafts_create", "ok");
    const { container } = render(
      wrap(<DescribeStep wsId="ws-1" files={files} onBack={vi.fn()} />),
    );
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
    await screen.findByRole("heading", {
      name: messages.describe.draftCreatedHeading,
    });
    expect(container.textContent).not.toContain("000000000301");
    expect(container.querySelector(".font-mono")).toBeNull();
  });

  it("explains the reconcile and merge template plans", () => {
    const draft = (explanation: Draft["explanation"]) =>
      ({
        planner: "template",
        definition: { nodes: [] },
        explanation,
        ai_disclosure: { sent_fields: [], samples_sent: false },
        validation: { valid: true, errors: [], warnings: [] },
      }) as unknown as Draft;
    const { container } = render(
      wrap(
        <>
          <PlannerExplanation
            draft={draft({
              key: "plans.reconcile",
              params: {
                key: "order_id",
                value: "amount",
                left: "a.csv",
                right: "b.csv",
              },
            })}
          />
          <PlannerExplanation
            draft={draft({ key: "plans.merge", params: { files: 2 } })}
          />
        </>,
      ),
    );
    const text = container.textContent ?? "";
    expect(text).toContain("a.csv");
    expect(text).toContain("b.csv");
    expect(text).not.toMatch(/plans\./);
  });
});
