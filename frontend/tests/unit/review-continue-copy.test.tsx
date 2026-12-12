import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunPlan } from "../../src/components/features/run-review/run-plan";
import { RunReview } from "../../src/components/features/run-review/run-review";
import type { Run } from "../../src/lib/api/runs";
import { PLAN_HASH, RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

const path = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const accepted = {
  code: "NUMBER_INVALID",
  path: "nodes/0/rows",
  node_id: "read",
  params: { column: "amount", options: ["continue"] },
};
const unanswerable = { code: "CSV_ROW_RAGGED", path: "x", params: {} };

beforeEach(() => {
  replace.mockClear();
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)(
  "continue option and run copy ($dir)",
  ({ dir, locale, messages }) => {
    const labels = messages.runReview;

    function wrap(children: React.ReactNode) {
      return (
        <div dir={dir}>
          <NextIntlClientProvider messages={messages} locale={locale}>
            <QueryClientProvider
              client={
                new QueryClient({
                  defaultOptions: { queries: { retry: false } },
                })
              }
            >
              {children}
            </QueryClientProvider>
          </NextIntlClientProvider>
        </div>
      );
    }

    function reviewing(issues: object[]) {
      server.use(
        http.get(path, () =>
          HttpResponse.json({
            ...run,
            state: "NEEDS_REVIEW",
            review_issues: issues,
          }),
        ),
      );
      render(wrap(<RunReview wsId="ws-1" runId={RUN_ID} />));
    }

    it("offers one clear choice, explains it, and submits value continue", async () => {
      const bodies = vi.fn();
      server.use(
        http.post(`${path}/resolve`, async ({ request }) => {
          bodies(await request.clone().json());
          return HttpResponse.json({ ...run, plan_hash: "b".repeat(64) });
        }),
      );
      reviewing([accepted]);
      const submit = await screen.findByRole<HTMLButtonElement>("button", {
        name: labels.submitAnswers,
      });
      const radio = screen.getByRole("radio", { name: labels.optionContinue });
      expect(screen.getAllByRole("radio")).toHaveLength(1);
      expect(
        document.getElementById(radio.getAttribute("aria-describedby") ?? "")
          ?.textContent,
      ).toBe(labels.optionContinueHint);
      expect(submit.disabled).toBe(true);
      fireEvent.click(radio);
      expect(submit.disabled).toBe(false);
      fireEvent.click(submit);
      await waitFor(() => expect(bodies).toHaveBeenCalledTimes(1));
      expect(bodies).toHaveBeenCalledWith({
        plan_hash: PLAN_HASH,
        choices: [
          { code: accepted.code, path: accepted.path, value: "continue" },
        ],
      });
      await waitFor(() => expect(replace).toHaveBeenCalled());
    });

    it("shows an unknown option as its raw value inside bdi and does not crash", async () => {
      reviewing([
        { ...accepted, params: { options: ["continue", "skip_row", 7] } },
      ]);
      const raw = await screen.findByRole("radio", { name: "skip_row" });
      expect(screen.getByText("skip_row").tagName).toBe("BDI");
      expect(screen.getByText("7").tagName).toBe("BDI");
      expect(raw.getAttribute("aria-describedby")).toBeNull();
      expect(screen.getAllByRole("radio")).toHaveLength(3);
    });

    it("does not say there is nothing to choose when an issue has options", async () => {
      reviewing([accepted, unanswerable]);
      expect(
        await screen.findByRole("heading", { name: labels.noChoiceSomeTitle }),
      ).toBeTruthy();
      expect(screen.queryByText(labels.noChoiceTitle)).toBeNull();
      expect(
        screen.getByRole("radio", { name: labels.optionContinue }),
      ).toBeTruthy();
    });

    const arabicSeconds: Record<number, string> = {
      1: "ثانية واحدة",
      2: "ثانيتان",
      3: "3 ثوانٍ",
      1200: "1,200 ثانية",
    };
    const englishSeconds: Record<number, string> = {
      1: "1 second",
      2: "2 seconds",
      3: "3 seconds",
      1200: "1,200 seconds",
    };

    it.each([1, 2, 3, 1200])(
      "explains RUN_TIMEOUT with %i seconds",
      async (seconds) => {
        const result: Run = {
          ...run,
          state: "NEEDS_REVIEW",
          review_issues: [
            { code: "RUN_TIMEOUT", path: "", params: { seconds } },
          ],
        };
        render(wrap(<RunPlan run={result} />));
        const expected =
          locale === "en"
            ? `The run took longer than its time limit of ${englishSeconds[seconds]}, so it was stopped.`
            : `تجاوز التشغيل حدّه الزمني وهو ${arabicSeconds[seconds]}، فتم إيقافه.`;
        expect(await screen.findByText(expected)).toBeTruthy();
        expect(screen.queryByText(labels.genericIssue)).toBeNull();
      },
    );

    it.each([1, 2, 3, 1200])(
      "explains NODE_TIMEOUT with %i seconds and what to do",
      async (seconds) => {
        const result: Run = {
          ...run,
          state: "NEEDS_REVIEW",
          review_issues: [
            {
              code: "NODE_TIMEOUT",
              path: "",
              node_id: "read",
              params: { seconds },
            },
          ],
        };
        render(wrap(<RunPlan run={result} />));
        const expected =
          locale === "en"
            ? `This step took longer than the allowed time (${englishSeconds[seconds]}), so it was stopped and nothing was kept from it. Try a smaller file, or split the file into parts.`
            : `استغرقت هذه الخطوة أكثر من الوقت المسموح به (${arabicSeconds[seconds]})، فتم إيقافها ولم يُحتفظ بأي نتيجة منها. جرّب ملفًا أصغر، أو قسّم الملف إلى أجزاء.`;
        expect(await screen.findByText(expected)).toBeTruthy();
        expect(screen.queryByText(labels.genericIssue)).toBeNull();
      },
    );

    it("explains RUN_CRASHED without the number of attempts", async () => {
      const result: Run = {
        ...run,
        state: "NEEDS_REVIEW",
        review_issues: [
          { code: "RUN_CRASHED", path: "", params: { attempts: 3 } },
        ],
      };
      render(wrap(<RunPlan run={result} />));
      const expected =
        locale === "en"
          ? "This run stopped because one step kept failing to finish, for example because a file was too large to process. Try again with smaller files."
          : "توقّف هذا التشغيل لأن إحدى الخطوات ظلّت تفشل في الانتهاء، مثلًا لأن أحد الملفات كان أكبر من أن يُعالَج. جرّب مرة أخرى بملفات أصغر.";
      expect(await screen.findByText(expected)).toBeTruthy();
    });
  },
);
