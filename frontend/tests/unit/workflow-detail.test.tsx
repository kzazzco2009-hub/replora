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
import WorkflowDetailPage from "../../src/app/[locale]/(app)/workflows/[workflowId]/page";
import { WORKFLOW_ID, workflowDetail } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const replace = vi.fn();
let routeId = WORKFLOW_ID;
vi.mock("next/navigation", () => ({
  useParams: () => ({ workflowId: routeId }),
  useRouter: () => ({ replace }),
}));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: { timezone: "Africa/Cairo", memberships: [{ id: "ws-1" }] },
  }),
}));
beforeEach(() => {
  replace.mockClear();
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
  const openDelete = async () => {
    fireEvent.click(await screen.findByRole("button", { name: labels.delete }));
    return screen.findByRole("dialog", { name: labels.deleteTitle });
  };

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
    expect(within(items[2]).getByText("3".repeat(8)).tagName).toBe("BDI");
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

  it("deletes once after confirmation, even on a double click, then returns to the list", async () => {
    const deleted = vi.fn();
    server.use(
      http.delete("/api/v1/workspaces/ws-1/workflows/:id", () => {
        deleted();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    show();
    const dialog = await openDelete();
    const confirm = within(dialog).getByRole("button", {
      name: labels.deleteConfirm,
    });
    // It looks as final as it is, like the other delete dialogs.
    expect(confirm.className).toContain("text-missing");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/${locale}/workflows`),
    );
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it("closes the confirm dialog with Escape without deleting", async () => {
    const deleted = vi.fn();
    server.use(
      http.delete("/api/v1/workspaces/ws-1/workflows/:id", () => {
        deleted();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    show();
    await openDelete();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(deleted).not.toHaveBeenCalled();
  });

  it("shows a failed delete by code and stays on the page", async () => {
    setScenario("workflows_delete", "PERMISSION_DENIED");
    show();
    const dialog = await openDelete();
    fireEvent.click(
      within(dialog).getByRole("button", { name: labels.deleteConfirm }),
    );
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      messages.errors.problem.PERMISSION_DENIED,
    );
    expect(screen.queryByText("internal detail")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});
