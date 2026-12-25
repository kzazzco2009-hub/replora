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
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { ResultsBrowser } from "../../src/components/features/results/results-browser";
import { artifact } from "../msw/handlers/results";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("offset=100"),
}));
afterEach(() => document.documentElement.removeAttribute("dir"));

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("row lineage ($dir)", ({ dir, locale, messages }) => {
  it("renders the whole page, inspects the file row, traps focus and restores it on Escape", async () => {
    document.documentElement.dir = dir;
    setScenario("outputs_preview", "large");
    const member = "<em>orders.csv</em>";
    const request = vi.fn(
      ({ params }: { params: { row?: string | readonly string[] } }) =>
        HttpResponse.json({
          sources_total: 130,
          sources: [
            { file_id: "import-1", member_path: member, row: 17, page: 2 },
            { file_id: "deleted-1", row: 4 },
          ],
          operations: [
            { id: "compare", version: 1 },
            { id: "future.operation", version: 2 },
          ],
          requestedRow: params.row,
        }),
    );
    server.use(
      http.get(
        "/api/v1/workspaces/ws-1/runs/run-1/outputs/:artifact/rows/:row/lineage",
        request,
      ),
      http.get("/api/v1/workspaces/ws-1/files/:file", ({ params }) =>
        params.file === "import-1"
          ? HttpResponse.json({ id: "import-1", display_name: "january.zip" })
          : new HttpResponse(null, { status: 404 }),
      ),
    );
    const client = new QueryClient();
    const labels = messages.results;
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={client}>
          <ResultsBrowser
            wsId="ws-1"
            runId="run-1"
            files={[artifact]}
            compared={{}}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    const region = await screen.findByRole("region", { name: labels.preview });
    expect(within(region).getAllByRole("row")).toHaveLength(101);
    // The API counts rows from 0 (the first mock row of this page is 107); the table and the sheet count from 1.
    expect(within(region).getAllByRole("rowheader")[0].textContent).toBe("108");
    const name = labels.lineage.openRow.replace("{row}", "108");
    const opener = screen.getByRole("button", { name });
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(opener.closest("tr")!);
    const dialog = await screen.findByRole("dialog", {
      name: labels.lineage.title,
    });
    expect(dialog.className).toContain("end-0");
    expect(dialog.closest("[dir]")?.getAttribute("dir")).toBe(dir);
    expect(await within(dialog).findByText(member)).toBeTruthy();
    // The user's own file name; the id only stands in for a file that is gone.
    expect(await within(dialog).findByText("january.zip")).toBeTruthy();
    expect(within(dialog).queryByText("import-1")).toBeNull();
    expect(await within(dialog).findByText("deleted-1")).toBeTruthy();
    expect(within(dialog).getByText("108")).toBeTruthy();
    expect(dialog.querySelector("em")).toBeNull();
    // 130 rows made this one, and two of them are listed.
    expect(within(dialog).getByText(/128/)).toBeTruthy();
    expect(
      within(dialog).getByText(messages.operations.compare.title, {
        exact: false,
      }),
    ).toBeTruthy();
    expect(within(dialog).getByText("future.operation")).toBeTruthy();
    expect(request.mock.calls[0][0].params.row).toBe("107");
    opener.focus();
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
