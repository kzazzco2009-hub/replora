import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunPlan } from "../../src/components/features/run-review/run-plan";
import { run } from "../msw/handlers/runs";

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("step detail ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.runReview;
  const title = messages.operations.parse_csv.title;

  async function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={run} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    return screen.findByRole("button", { name: title });
  }

  it("opens from the station and gives focus back on Escape", async () => {
    const station = await show();
    station.focus();
    // A native button turns Enter into a click.
    fireEvent.click(station);
    const dialog = await screen.findByRole("dialog", { name: title });
    expect(
      within(dialog).getByText(
        labels.stepOf.replace("{position}", "1").replace("{total}", "1"),
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(labels.inputs)).toBeTruthy();
    expect(
      within(dialog).getByText(messages.errors.validation.MISSING),
    ).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(station));
  });

  it("is a bottom sheet on a phone and a side panel from sm", async () => {
    fireEvent.click(await show());
    const classes = (await screen.findByRole("dialog")).className.split(" ");
    expect(classes).toContain("max-sm:bottom-0");
    expect(classes).toContain("sm:end-0");
  });

  it("tells a screen reader what the station holds", async () => {
    const station = await show();
    expect(station.getAttribute("aria-haspopup")).toBe("dialog");
    const described = station
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "");
    expect(described.join(" ")).toContain(
      locale === "en" ? "1 issue" : "مشكلة واحدة",
    );
  });
});
