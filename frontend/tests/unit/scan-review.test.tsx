import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { ScanReview } from "../../src/components/features/run-review/scan-review";
import type { RunIssue } from "../../src/lib/api/runs";
import { problem, RUN_ID } from "../msw/handlers/runs";
import { server } from "../msw/server";

const scanPath = `/api/v1/workspaces/ws-1/runs/${RUN_ID}/scan`;
const warning = (code: string, pages: number[]): RunIssue => ({
  code,
  path: "file",
  node_id: "ocr",
  params: { pages, count: pages.length },
});
const jpeg = (page: number) => `data:image/jpeg;base64,${btoa(`page ${page}`)}`;

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("ScanReview ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.scanReview;
  const fill = (text: string, values: Record<string, number>) =>
    text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
  const pageOf = (page: number) => fill(labels.pageOf, { page, total: 3 });
  const image = (page: number) =>
    screen.findByRole("img", { name: fill(labels.imageAlt, { page }) });
  const button = (name: string) => screen.getByRole("button", { name });

  function renderScan(issues = [warning("OCR_ARABIC_REVIEW", [1, 3])]) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider messages={messages} locale={locale}>
          <QueryClientProvider client={client}>
            <ScanReview wsId="ws-1" runId={RUN_ID} issues={issues} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  it("shows every line beside its page's image, and marks only the weak ones in words", async () => {
    renderScan([warning("OCR_LOW_CONFIDENCE", [3])]);

    const weak = await screen.findByRole("listitem");
    expect(weak.textContent).toContain("رقم الهاف 01298092220");
    expect(weak.textContent).toContain(labels.lowConfidence);
    expect((await image(3)).getAttribute("src")).toBe(jpeg(3));

    fireEvent.click(button(labels.previous));
    fireEvent.click(button(labels.previous));
    const lines = screen.getAllByRole("listitem");
    expect(lines.map((line) => line.textContent)).toEqual([
      "أمر شراء",
      "Total 33704.00",
    ]);
    expect(lines[0].getAttribute("dir")).toBe("auto");
    expect((await image(1)).getAttribute("src")).toBe(jpeg(1));
  });

  it("opens on the first page a warning names, and pages between the ends", async () => {
    renderScan([
      warning("OCR_ARABIC_REVIEW", [3]),
      warning("OCR_PAGES_WITHOUT_TEXT", [2]),
    ]);

    expect(await screen.findByText(pageOf(2))).toBeTruthy();
    expect(screen.getByText(labels.noText)).toBeTruthy();

    fireEvent.click(button(labels.next));
    expect(screen.getByText(pageOf(3))).toBeTruthy();
    expect(button(labels.next).hasAttribute("disabled")).toBe(true);

    fireEvent.click(button(labels.previous));
    fireEvent.click(button(labels.previous));
    expect(screen.getByText(pageOf(1))).toBeTruthy();
    expect(button(labels.previous).hasAttribute("disabled")).toBe(true);
  });

  it("says that a deleted file's image is gone, and keeps the text", async () => {
    server.use(
      http.get(`${scanPath}/pages/1/image`, () => problem(404, "NOT_FOUND")),
    );
    renderScan();

    expect(await screen.findByText(labels.imageGone)).toBeTruthy();
    expect(screen.getByText("أمر شراء")).toBeTruthy();
    expect(screen.queryByRole("button", { name: labels.enlarge })).toBeNull();
  });

  it("offers another try when the image fails for another reason", async () => {
    server.use(
      http.get(`${scanPath}/pages/1/image`, () => HttpResponse.error(), {
        once: true,
      }),
    );
    renderScan();

    fireEvent.click(await screen.findByRole("button", { name: labels.retry }));

    expect(await image(1)).toBeTruthy();
  });

  it("offers another try when the text can't be loaded", async () => {
    server.use(http.get(scanPath, () => HttpResponse.error(), { once: true }));
    renderScan();

    fireEvent.click(await screen.findByRole("button", { name: labels.retry }));

    expect(await screen.findByText("أمر شراء")).toBeTruthy();
  });

  it("enlarges the page in a dialog", async () => {
    renderScan();
    await image(1);

    fireEvent.click(button(labels.enlarge));

    const dialog = await screen.findByRole("dialog", { name: pageOf(1) });
    expect(within(dialog).getByRole("img").getAttribute("src")).toBe(jpeg(1));
  });
});
