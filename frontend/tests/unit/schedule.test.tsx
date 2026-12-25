import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import {
  dayName,
  suggestPattern,
} from "../../src/components/features/workflows/schedule-days";
import { WorkflowDetail } from "../../src/components/features/workflows/workflow-detail";
import type { Schedule } from "../../src/lib/api/workflows";
import { WORKFLOW_ID, workflowDetail } from "../msw/handlers/workflows";
import { problem } from "../msw/handlers/runs";
import { server } from "../msw/server";

let role = "owner";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: { timezone: "Africa/Cairo", memberships: [{ id: "ws-1", role }] },
  }),
}));

const url = `/api/v1/workspaces/ws-1/workflows/${WORKFLOW_ID}`;
const latestHash = "3".repeat(64);
let schedule: Schedule | null;
let sent: unknown[];

const saved = (changes: Partial<Schedule> = {}): Schedule => ({
  plan_hash: latestHash,
  days: [1, 4],
  patterns: ["orders*.csv", "payments*.csv"],
  approved_by: "01937a5e-7f00-7000-8000-000000000001",
  next_run_at: "2026-12-28T03:00:00Z",
  last_at: null,
  last_outcome: null,
  last_run_id: null,
  ...changes,
});

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  role = "owner";
  schedule = null;
  sent = [];
  server.use(
    http.get(url, () => HttpResponse.json({ ...workflowDetail, schedule })),
    http.put(`${url}/schedule`, async ({ request }) => {
      const body = (await request.json()) as Partial<Schedule>;
      sent.push(body);
      schedule = saved(body);
      return HttpResponse.json(schedule);
    }),
    http.delete(`${url}/schedule`, () => {
      schedule = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

describe("the suggested file name", () => {
  it.each([
    ["orders.csv", "orders*.csv"],
    ["orders 2026-12-25.csv", "orders*.csv"],
    ["طلبات ٢٠٢٦.xlsx", "طلبات*.xlsx"],
    ["report(3)", "report*"],
    ["2026-12.csv", "*.csv"],
    [null, ""],
  ])("%s → %s", (name, pattern) => {
    expect(suggestPattern(name)).toBe(pattern);
  });

  it("day 1 is Monday and day 7 is Sunday", () => {
    expect([1, 7].map((day) => dayName("en", day))).toEqual([
      "Monday",
      "Sunday",
    ]);
  });
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)(
  "the schedule of a workflow ($dir)",
  ({ dir, locale, messages }) => {
    const t = messages.schedule;

    function show() {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <div dir={dir}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <QueryClientProvider client={client}>
              <WorkflowDetail wsId="ws-1" workflowId={WORKFLOW_ID} />
            </QueryClientProvider>
          </NextIntlClientProvider>
        </div>,
      );
    }
    async function openForm(button: string) {
      fireEvent.click(await screen.findByRole("button", { name: button }));
      const dialog = await screen.findByRole("dialog", { name: t.title });
      await within(dialog).findByRole("button", { name: t.save });
      return within(dialog);
    }
    const day = (n: number) => dayName(locale, n);

    it("saves the days and names with the plan that was shown and approved", async () => {
      show();
      expect(await screen.findByText(t.none)).toBeTruthy();
      const form = await openForm(t.set);
      const save = form.getByRole<HTMLButtonElement>("button", {
        name: t.save,
      });
      fireEvent.click(form.getByRole("checkbox", { name: day(1) }));
      const [orders, payments] = form.getAllByRole("textbox");
      fireEvent.change(orders, { target: { value: " orders*.csv " } });
      fireEvent.change(payments, { target: { value: "payments*.csv" } });
      expect(form.getByRole("list", { name: t.plan })).toBeTruthy();
      expect(save.disabled).toBe(true);
      fireEvent.click(form.getByRole("checkbox", { name: t.approve }));
      fireEvent.click(save);
      await waitFor(() =>
        expect(sent).toEqual([
          {
            plan_hash: latestHash,
            days: [1],
            patterns: ["orders*.csv", "payments*.csv"],
          },
        ]),
      );
      expect(await screen.findByText("orders*.csv")).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("changing it starts from what is saved, and asks for approval again", async () => {
      schedule = saved();
      show();
      const form = await openForm(t.change);
      const ticked = form
        .getAllByRole<HTMLInputElement>("checkbox")
        .filter((box) => box.checked);
      expect(ticked.map((box) => box.parentElement?.textContent)).toEqual([
        day(1),
        day(4),
      ]);
      expect(
        form.getByRole<HTMLButtonElement>("button", { name: t.save }).disabled,
      ).toBe(true);
    });

    it("says why the last day did not run", async () => {
      schedule = saved({
        last_at: "2026-12-24T03:00:00Z",
        last_outcome: "no_file",
      });
      show();
      expect(
        await screen.findByText(new RegExp(t.outcomes.no_file)),
      ).toBeTruthy();
      expect(screen.queryByRole("link", { name: t.openRun })).toBeNull();
    });

    it("links to the last run, and says when a newer version needs approval", async () => {
      schedule = saved({
        plan_hash: "1".repeat(64),
        last_at: "2026-12-24T03:00:00Z",
        last_outcome: "needs_approval",
        last_run_id: "run-9",
      });
      show();
      const link = await screen.findByRole("link", { name: t.openRun });
      expect(link.getAttribute("href")).toBe(`/${locale}/runs/run-9`);
      expect(screen.getByText(t.outdated)).toBeTruthy();
    });

    it("is removed, and a stopped one says so", async () => {
      schedule = saved({ next_run_at: null });
      show();
      expect(await screen.findByText(t.stopped)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: t.remove }));
      expect(await screen.findByText(t.none)).toBeTruthy();
    });

    it("says when the plan changed before it was saved", async () => {
      server.use(
        http.put(`${url}/schedule`, () => problem(409, "PLAN_HASH_MISMATCH")),
      );
      schedule = saved();
      show();
      const form = await openForm(t.change);
      fireEvent.click(form.getByRole("checkbox", { name: t.approve }));
      fireEvent.click(form.getByRole("button", { name: t.save }));
      expect(
        await form.findByText(messages.errors.problem.PLAN_HASH_MISMATCH),
      ).toBeTruthy();
    });

    it("a viewer sees it but can't change it", async () => {
      role = "viewer";
      schedule = saved();
      show();
      expect(await screen.findByText("orders*.csv")).toBeTruthy();
      expect(screen.queryByRole("button", { name: t.change })).toBeNull();
      expect(screen.queryByRole("button", { name: t.remove })).toBeNull();
    });
  },
);
