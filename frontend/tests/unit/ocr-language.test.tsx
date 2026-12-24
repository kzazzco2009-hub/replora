import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DraftParams } from "../../src/components/features/describe/draft-params";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

afterAll(installSelectJsdomPolyfills());

type Node = Draft["definition"]["nodes"][number];

const draftWith = (node: Node) =>
  ({
    id: "d1",
    definition: { nodes: [node], edges: [], inputs: [], outputs: [] },
    validation: { valid: true, errors: [], warnings: [] },
  }) as unknown as Draft;

const ocr = (params: Node["params"] = {}) =>
  draftWith({ id: "file_ocr", operation: { id: "ocr", version: 1 }, params });

/** As `GET /operations` answers (backend `app/ops/registry.py`). */
const operations = [
  {
    id: "ocr",
    version: 1,
    params_schema: {
      properties: {
        language: { type: "string", enum: ["ar", "en"], default: "ar" },
      },
    },
  },
  {
    id: "clean_text",
    version: 1,
    params_schema: {
      properties: {
        spaces: { type: "boolean", default: true },
        arabic_marks: { type: "boolean", default: false },
      },
    },
  },
];

const url = "/api/v1/workspaces/ws-1/drafts/d1";
const answer = (body: Draft) =>
  HttpResponse.json(body, { headers: { ETag: '"v1"' } });

function show(locale: "en" | "ar", draft: Draft) {
  server.use(http.get(url, () => answer(draft)));
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : ar}
    >
      <QueryClientProvider client={new QueryClient()}>
        <DraftParams draftId="d1" onSaved={() => {}} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  server.use(
    http.get("/api/v1/auth/me", () =>
      HttpResponse.json({ id: "u1", memberships: [{ id: "ws-1" }] }),
    ),
    http.get("/api/v1/operations", () => HttpResponse.json(operations)),
  );
});

describe.each([
  { locale: "en", t: en.describe.params },
  { locale: "ar", t: ar.describe.params },
] as const)("the OCR language ($locale)", ({ locale, t }) => {
  it("is in view, with the language that will be used", async () => {
    show(locale, ocr());
    const language = await screen.findByRole("combobox", {
      name: t.fields.language,
    });
    expect(language.closest("details")!.open).toBe(true);
    expect(language.textContent).toContain(t.options.ar);
  });

  it("shows the saved choice", async () => {
    show(locale, ocr({ language: "en" }));
    const language = await screen.findByRole("combobox", {
      name: t.fields.language,
    });
    expect(language.textContent).toContain(t.options.en);
  });
});

it("saves the chosen language", async () => {
  const sent: Draft["definition"][] = [];
  server.use(
    http.patch(url, async ({ request }) => {
      sent.push(((await request.json()) as Draft).definition);
      return answer(ocr({ language: "en" }));
    }),
  );
  show("en", ocr());
  const t = en.describe.params;
  const language = await screen.findByRole("combobox", {
    name: t.fields.language,
  });
  fireEvent.keyDown(language, { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: t.options.en }), {
    key: "Enter",
  });
  expect(screen.queryByRole("option", { name: t.default })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: t.save }));
  await screen.findByText(t.saved);
  expect(sent[0].nodes[0].params).toEqual({ language: "en" });
});

it("ticks a setting that is on by default, and keeps the panel closed", async () => {
  show(
    "en",
    draftWith({
      id: "clean",
      operation: { id: "clean_text", version: 1 },
      params: {},
    }),
  );
  const { fields } = en.describe.params;
  const spaces = await screen.findByLabelText<HTMLInputElement>(fields.spaces);
  expect(spaces.checked).toBe(true);
  expect(
    screen.getByLabelText<HTMLInputElement>(fields.arabic_marks).checked,
  ).toBe(false);
  expect(spaces.closest("details")!.open).toBe(false);
});
