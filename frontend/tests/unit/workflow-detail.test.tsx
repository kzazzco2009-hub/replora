import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import WorkflowDetailPage from "../../src/app/[locale]/(app)/workflows/[workflowId]/page";
import { WORKFLOW_ID, workflowDetail } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";

let routeId = WORKFLOW_ID;
vi.mock("next/navigation", () => ({
  useParams: () => ({ workflowId: routeId }),
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: { timezone: "Africa/Cairo", memberships: [{ id: "ws-1" }] },
  }),
}));
beforeEach(() => {
  routeId = WORKFLOW_ID;
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("workflow detail ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.workflowDetail;
  const version = (n: number) => labels.version.replace("{version}", String(n));
  function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <WorkflowDetailPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  it("shows a loading state, then the name, latest version and history oldest first", async () => {
    show();
    expect(screen.getByRole("status", { name: labels.loading })).toBeTruthy();
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading.querySelector("bdi")?.textContent).toBe(workflowDetail.name);
    const items = within(
      screen.getByRole("list", { name: labels.versions }),
    ).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(
      [1, 2, 3].map((n) => expect.stringContaining(version(n))),
    );
    expect(items[0].textContent).not.toContain(labels.latest);
    expect(items[2].textContent).toContain(labels.latest);
    expect(items[2].querySelector("svg")).not.toBeNull();
    expect(items[2].querySelector("bdi")?.textContent).toBe("3".repeat(8));
  });

  it("says the workflow no longer exists on 404 and links back to the list", async () => {
    routeId = "gone";
    show();
    expect(await screen.findByText(labels.notFound)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: labels.backToList })
        .getAttribute("href"),
    ).toBe(`/${locale}/workflows`);
  });

  it("maps other problems by code and retries", async () => {
    setScenario("workflows_get", "RATE_LIMITED");
    show();
    expect(
      await screen.findByText(messages.errors.problem.RATE_LIMITED),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
    setScenario("workflows_get", "ok");
    fireEvent.click(screen.getByRole("button", { name: labels.retry }));
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
  });
});
