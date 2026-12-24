import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunPlan } from "../../src/components/features/run-review/run-plan";
import type { Run } from "../../src/lib/api/runs";
import { run } from "../msw/handlers/runs";

const [first] = run.definition.nodes;
const ids = ["read", "middle", "last"];
const plan: Run = {
  ...run,
  definition: {
    ...run.definition,
    nodes: ids.map((id) => ({ ...first, id })),
    edges: ids.slice(1).map((id, index) => ({
      source: { node_id: ids[index], port: "table" },
      target: { node_id: id, port: "file" },
    })),
  },
};

/** The rail is horizontal from `lg` up and vertical below it. */
const screenIs = (laptop: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: laptop }));
afterEach(() => vi.unstubAllGlobals());

describe.each([
  { dir: "ltr", locale: "en", messages: en, next: "ArrowRight" },
  { dir: "rtl", locale: "ar", messages: ar, next: "ArrowLeft" },
] as const)("pipeline rail ($dir)", ({ dir, locale, messages, next }) => {
  const labels = messages.runReview;
  const previous = next === "ArrowRight" ? "ArrowLeft" : "ArrowRight";

  async function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={plan} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const rail = await screen.findByRole("list", { name: labels.pipeline });
    return { rail, stations: within(rail).getAllByRole("button") };
  }
  const press = (key: string) =>
    fireEvent.keyDown(document.activeElement!, { key });
  const tabStops = (stations: HTMLElement[]) =>
    stations.map((station) => station.tabIndex);

  it("is one Tab stop that follows the focused station", async () => {
    screenIs(true);
    const { stations } = await show();
    expect(tabStops(stations)).toEqual([0, -1, -1]);
    stations[0].focus();
    press(next);
    expect(document.activeElement).toBe(stations[1]);
    await waitFor(() => expect(tabStops(stations)).toEqual([-1, 0, -1]));
  });

  it("moves left and right as the steps are laid out on a laptop", async () => {
    screenIs(true);
    const { stations } = await show();
    stations[0].focus();
    press(previous);
    expect(document.activeElement).toBe(stations[0]);
    press(next);
    press(next);
    press(next);
    expect(document.activeElement).toBe(stations[2]);
    press(previous);
    expect(document.activeElement).toBe(stations[1]);
    press("Home");
    expect(document.activeElement).toBe(stations[0]);
    press("End");
    expect(document.activeElement).toBe(stations[2]);
    // Up and down stay with the page.
    expect(press("ArrowUp")).toBe(true);
    expect(document.activeElement).toBe(stations[2]);
  });

  it("moves up and down on the vertical rail", async () => {
    screenIs(false);
    const { stations } = await show();
    stations[0].focus();
    press("ArrowDown");
    expect(document.activeElement).toBe(stations[1]);
    press("ArrowUp");
    expect(document.activeElement).toBe(stations[0]);
    press(next);
    expect(document.activeElement).toBe(stations[0]);
  });

  it("opens the detail of the station the arrows reached", async () => {
    screenIs(true);
    const { stations } = await show();
    stations[0].focus();
    press(next);
    // A native button turns Enter into a click.
    fireEvent.click(document.activeElement!);
    expect(
      within(await screen.findByRole("dialog")).getByText(
        labels.stepOf.replace("{position}", "2").replace("{total}", "3"),
      ),
    ).toBeTruthy();
    press("Escape");
    await waitFor(() => expect(document.activeElement).toBe(stations[1]));
  });

  it("tells a screen reader how to move along the rail", async () => {
    const { rail } = await show();
    expect(screen.getByText(labels.railHint).id).toBe(
      rail.getAttribute("aria-describedby"),
    );
  });
});
