import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { NewRunPage } from "../../src/app/[locale]/(app)/new-run/new-run-page";
import { RunReview } from "../../src/components/features/run-review/run-review";
import { RunProgress } from "../../src/components/features/run-progress/run-progress";
import { WorkflowDetail } from "../../src/components/features/workflows/workflow-detail";
import { NewRunLink } from "../../src/components/features/new-run-link";
import { RUN_ID, reviewQuestions, run } from "../msw/handlers/runs";
import { WORKFLOW_ID } from "../msw/handlers/workflows";
import { server } from "../msw/server";

const me = vi.hoisted(() => ({ role: "viewer" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: {
      timezone: "Africa/Cairo",
      memberships: [{ id: "ws-1", role: me.role }],
    },
  }),
}));

const serveRun = (patch: object) =>
  server.use(
    http.get(`/api/v1/workspaces/ws-1/runs/${RUN_ID}`, () =>
      HttpResponse.json({ ...run, ...patch }),
    ),
  );

beforeEach(() => {
  me.role = "viewer";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("what a viewer is offered ($dir)", ({ dir, locale, messages }) => {
  function show(page: ReactNode) {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            {page}
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  const button = (name: string) => screen.queryByRole("button", { name });
  const link = (name: string) => screen.queryByRole("link", { name });

  it("the new run page says no, with no upload", () => {
    show(<NewRunPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      messages.viewer.newRunTitle,
    );
    expect(screen.getByText(messages.viewer.newRunBody)).toBeTruthy();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("offers no new run link in an empty list", () => {
    show(<NewRunLink label="start" />);
    expect(link("start")).toBeNull();
  });

  it("the review shows the plan without approval", async () => {
    show(<RunReview wsId="ws-1" runId={RUN_ID} />);
    await screen.findByText(messages.viewer.approve);
    expect(button(messages.runReview.approve)).toBeNull();
  });

  it("the review asks a viewer no questions", async () => {
    serveRun({ state: "NEEDS_REVIEW", review_issues: reviewQuestions });
    show(<RunReview wsId="ws-1" runId={RUN_ID} />);
    await screen.findByText(messages.viewer.approve);
    expect(button(messages.runReview.submitAnswers)).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("a live run has no cancel but keeps the review link", async () => {
    serveRun({ state: "AWAITING_APPROVAL" });
    show(<RunProgress wsId="ws-1" runId={RUN_ID} />);
    await screen.findByRole("link", { name: messages.runReview.heading });
    expect(button(messages.runProgress.cancel)).toBeNull();
  });

  it("a finished run links to its results but not to a new run", async () => {
    serveRun({ state: "SUCCEEDED" });
    show(<RunProgress wsId="ws-1" runId={RUN_ID} />);
    await screen.findByRole("link", {
      name: messages.runProgress.viewResults,
    });
    expect(link(messages.nav.newRun)).toBeNull();
  });

  it("a workflow can be read, not run or deleted", async () => {
    show(<WorkflowDetail wsId="ws-1" workflowId={WORKFLOW_ID} />);
    await screen.findByRole("list", { name: messages.workflowDetail.versions });
    expect(button(messages.runAgain.action)).toBeNull();
    expect(button(messages.workflowDetail.delete)).toBeNull();
  });

  it("a member is offered the same actions", async () => {
    me.role = "member";
    serveRun({ state: "AWAITING_APPROVAL" });
    show(
      <>
        <RunReview wsId="ws-1" runId={RUN_ID} />
        <WorkflowDetail wsId="ws-1" workflowId={WORKFLOW_ID} />
      </>,
    );
    await screen.findByRole("button", { name: messages.runReview.approve });
    await screen.findByRole("button", { name: messages.runAgain.action });
    expect(button(messages.workflowDetail.delete)).not.toBeNull();
    expect(screen.queryByText(messages.viewer.approve)).toBeNull();
  });
});
