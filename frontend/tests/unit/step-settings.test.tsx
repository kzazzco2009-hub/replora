import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { StepSettings } from "../../src/components/features/run-review/step-settings";
import type { Operation } from "../../src/lib/api/runs";

const operation = (id: string, properties: object) =>
  ({
    id,
    version: 1,
    title_key: "",
    inputs: [],
    outputs: [],
    params_schema: { properties },
  }) as Operation;

describe.each([
  { locale: "en", messages: en },
  { locale: "ar", messages: ar },
] as const)("a step's settings in the review ($locale)", (page) => {
  const { fields, options } = page.messages.describe.params;
  const show = (step: Operation, params: Record<string, unknown>) =>
    render(
      <NextIntlClientProvider locale={page.locale} messages={page.messages}>
        <StepSettings operation={step} params={params} />
      </NextIntlClientProvider>,
    );
  const value = (label: string) =>
    screen.getByText(label, { selector: "dt" }).nextElementSibling!;

  it("read like the form: names, choices, lists, yes and no", () => {
    show(operation("filter_rows", { test: { enum: ["greater"] } }), {
      test: "greater",
      value: "1000",
      columns: ["a", "b"],
      keep_original: false,
    });
    expect(value(fields.test).textContent).toBe(options.greater);
    expect(value(fields.filter_rows_value).textContent).toBe("1000");
    expect(
      [...value(fields.columns).querySelectorAll("bdi")].map(
        (name) => name.textContent,
      ),
    ).toEqual(["a", "b"]);
    expect(value(fields.keep_original).textContent).toBe(
      page.messages.runReview.no,
    );
  });

  it("show a formula exactly, left to right", () => {
    const formula = 'if([a] > 1, "نعم", "")';
    show(operation("compute_column", { formula: { format: "formula" } }), {
      formula,
    });
    const code = value(fields.formula).querySelector("code")!;
    expect([code.textContent, code.dir]).toEqual([formula, "ltr"]);
  });

  it("say nothing when the step has none", () => {
    expect(show(operation("parse_csv", {}), {}).container.textContent).toBe("");
  });
});
