import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunPlan } from "../../src/components/features/run-review/run-plan";
import type { Run } from "../../src/lib/api/runs";
import { run } from "../msw/handlers/runs";

const read = run.definition.nodes[0];
const input = (name: string, label: string | null, nodeId: string) => ({
  name,
  label,
  artifact_type: "RawFile" as const,
  columns: [],
  targets: [{ node_id: nodeId, port: "file" }],
});

/** Two "Read a CSV file" cards must say which file each one reads (P11 F-11). */
describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("RunPlan file names ($dir)", ({ dir, locale, messages }) => {
  function show(result: Run) {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={result} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    return screen.findAllByRole("article");
  }

  it("names the file each read step takes, from the input that targets it", async () => {
    const cards = await show({
      ...run,
      definition: {
        ...run.definition,
        nodes: [
          { ...read, id: "read_left" },
          { ...read, id: "read_right" },
        ],
        inputs: [
          input("left", "orders.csv", "read_left"),
          input("right", "payments.csv", "read_right"),
        ],
      },
      nodes: [],
    });
    expect(cards).toHaveLength(2);
    for (const [card, name] of [
      [cards[0], "orders.csv"],
      [cards[1], "payments.csv"],
    ] as const) {
      const file = within(card).getByText(name);
      expect(file.tagName).toBe("BDI");
      // A plain <bdi> in a block starts where the title starts; dir="ltr" would stick it to the left in Arabic.
      expect(file.hasAttribute("dir")).toBe(false);
      expect(file.parentElement?.tagName).toBe("P");
    }
    expect(within(cards[0]).queryByText("payments.csv")).toBeNull();
  });

  it("shows no file line on a replay, whose labels name the planned files", async () => {
    const [card] = await show({
      ...run,
      definition: {
        ...run.definition,
        workflow_version: 1,
        inputs: [input("left", "orders.csv", "read")],
      },
    });
    expect(within(card).queryByText("orders.csv")).toBeNull();
    expect(card.querySelector("p")).toBeNull();
  });

  it("shows no file line for a step with no named input", async () => {
    const [card] = await show({
      ...run,
      definition: {
        ...run.definition,
        inputs: [input("left", null, "read")],
      },
    });
    expect(card.querySelector("p")).toBeNull();
  });
});
