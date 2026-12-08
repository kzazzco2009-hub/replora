import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DescribeStep } from "../../src/components/features/describe/describe-step";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const FILES = [
  { id: "file-orders", displayName: "orders.csv" },
  { id: "file-payments", displayName: "payments.csv" },
];

let restorePolyfills: () => void;

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
  vi.stubEnv("NEXT_PUBLIC_AI_PLANNER", "false");
});

afterEach(() => {
  restorePolyfills();
  vi.unstubAllEnvs();
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)(
  "describe step, AI planner off ($dir)",
  ({ dir, locale, messages }) => {
    const t = messages.describe.ai;

    function show() {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <div dir={dir}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <QueryClientProvider client={client}>
              <DescribeStep wsId="ws-1" files={FILES} onBack={vi.fn()} />
            </QueryClientProvider>
          </NextIntlClientProvider>
        </div>,
      );
    }

    it("offers templates only: no prompt choice, prompt box, consent or disclosure", async () => {
      show();

      expect(await screen.findAllByRole("radio")).toHaveLength(2);
      expect(screen.queryByRole("group", { name: t.modeLabel })).toBeNull();
      for (const label of [t.useAi, t.useTemplate]) {
        expect(screen.queryByRole("button", { name: label })).toBeNull();
      }
      expect(screen.queryByLabelText(t.promptLabel)).toBeNull();
      expect(screen.queryByLabelText(t.consent)).toBeNull();
      expect(screen.queryByText(t.disclosureDefault)).toBeNull();
      expect(screen.queryByText(t.samplesOff)).toBeNull();
    });

    it("creates a template draft and never sends planner ai", async () => {
      setScenario("drafts_create", "ok");
      const bodies: unknown[] = [];
      server.use(
        http.post("/api/v1/workspaces/ws-1/drafts", async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json({}, { status: 500 });
        }),
      );
      show();
      fireEvent.click((await screen.findAllByRole("radio"))[0]);
      const slots = messages.templates.reconcile.inputs;
      for (const [label, file] of [
        [slots[0], "orders.csv"],
        [slots[1], "payments.csv"],
      ]) {
        fireEvent.click(await screen.findByLabelText(label));
        fireEvent.click(screen.getByRole("option", { name: file }));
      }
      fireEvent.click(
        screen.getByRole("button", { name: messages.describe.createDraft }),
      );

      await waitFor(() => expect(bodies).toHaveLength(1));
      expect(bodies[0]).toEqual({
        file_ids: ["file-orders", "file-payments"],
        prompt: "",
        planner: "template",
        template_id: "reconcile",
        share_samples: false,
      });
    });

    it("shows the template draft without the AI badge or disclosure", async () => {
      setScenario("drafts_create", "ok");
      show();
      fireEvent.click((await screen.findAllByRole("radio"))[0]);
      const slots = messages.templates.reconcile.inputs;
      for (const [label, file] of [
        [slots[0], "orders.csv"],
        [slots[1], "payments.csv"],
      ]) {
        fireEvent.click(await screen.findByLabelText(label));
        fireEvent.click(screen.getByRole("option", { name: file }));
      }
      fireEvent.click(
        screen.getByRole("button", { name: messages.describe.createDraft }),
      );

      await screen.findByText(messages.describe.draftCreatedHeading);
      expect(screen.queryByText(t.badge)).toBeNull();
      expect(screen.queryByText(t.writtenByAi)).toBeNull();
      expect(screen.queryByText(t.sentHeading)).toBeNull();
    });
  },
);
