import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DescribeStep } from "../../src/components/features/describe/describe-step";
import messages from "../../messages/en.json";
import { RUN_ID } from "../msw/handlers/runs";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push }) }));

const FILES = [
  { id: "file-orders", displayName: "orders.csv" },
  { id: "file-payments", displayName: "payments.csv" },
];

let restorePolyfills: () => void;

beforeEach(() => {
  push.mockClear();
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
});

afterEach(() => {
  restorePolyfills();
});

function renderStep(
  dir: "ltr" | "rtl" = "ltr",
  files: ComponentProps<typeof DescribeStep>["files"] = FILES,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onBack = vi.fn();
  const view = render(
    <div dir={dir}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={client}>
          <DescribeStep wsId="ws-1" files={files} onBack={onBack} />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>,
  );
  return { ...view, onBack };
}

async function chooseTemplate(name: string) {
  fireEvent.click(await screen.findByRole("radio", { name: new RegExp(name) }));
}

function assign(inputLabel: string, fileLabel: string) {
  fireEvent.click(screen.getByLabelText(inputLabel));
  fireEvent.click(screen.getByRole("option", { name: fileLabel }));
}

async function chooseTemplateAndAssignBoth() {
  await chooseTemplate("Match orders with payments");
  assign("Orders", "orders.csv");
  assign("Payments", "payments.csv");
}

describe.each(["ltr", "rtl"] as const)("DescribeStep (dir=%s)", (dir) => {
  it("lists the templates as a radiogroup, cards with a check icon when selected", async () => {
    renderStep(dir);

    const radios = await screen.findAllByRole("radio");
    expect(radios).toHaveLength(2);
    const card = radios[0].closest("div") as HTMLElement;
    const iconBefore = card.querySelector("svg")?.outerHTML;

    fireEvent.click(radios[0]);

    expect(card.querySelector("svg")?.outerHTML).not.toBe(iconBefore);
  });
});

describe("DescribeStep behavior", () => {
  it("shows the right input slots, labelled, once a template is chosen", async () => {
    renderStep();
    await chooseTemplate("Match orders with payments");

    expect(screen.getByLabelText("Orders")).toBeTruthy();
    expect(screen.getByLabelText("Payments")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "Create draft" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("enables Create draft only once every input has a file, and creates it", async () => {
    setScenario("drafts_create", "ok");
    renderStep();
    await chooseTemplate("Match orders with payments");

    assign("Orders", "orders.csv");
    expect(
      screen
        .getByRole("button", { name: "Create draft" })
        .hasAttribute("disabled"),
    ).toBe(true);

    assign("Payments", "payments.csv");
    expect(
      screen
        .getByRole("button", { name: "Create draft" })
        .hasAttribute("disabled"),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Create draft" }));

    const review = await screen.findByRole("button", { name: "Review" });
    expect(screen.getByText("Draft created")).toBeTruthy();
    expect(
      screen.getByText(
        "Compare orders.csv with payments.csv row by row and show what matches and what differs.",
      ),
    ).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(review);
    await waitFor(() =>
      expect(push).toHaveBeenCalledExactlyOnceWith(`/runs/${RUN_ID}/review`),
    );
  });

  it("keeps an invalid draft from approval and says why", async () => {
    setScenario("runs_create", "DRAFT_INVALID");
    renderStep();
    await chooseTemplateAndAssignBoth();
    fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      messages.errors.problem.DRAFT_INVALID,
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("doesn't offer the same file for two inputs", async () => {
    renderStep();
    await chooseTemplate("Match orders with payments");
    assign("Orders", "orders.csv");

    fireEvent.click(screen.getByLabelText("Payments"));

    expect(screen.queryByRole("option", { name: "orders.csv" })).toBeNull();
    expect(screen.getByRole("option", { name: "payments.csv" })).toBeTruthy();
  });

  it.each([
    ["template_id_missing", /This field is required/],
    ["file_ids_item_invalid", /This value isn't valid/], // no operation_codes catalogue yet
    ["file_not_found", /couldn't be found/],
  ])("maps the %s error to %s, never raw detail", async (scenario, text) => {
    setScenario("drafts_create", scenario);
    renderStep();
    await chooseTemplateAndAssignBoth();

    fireEvent.click(screen.getByRole("button", { name: "Create draft" }));

    await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
  });

  it("says so when creating the draft never reaches the server", async () => {
    server.use(
      http.post("/api/v1/workspaces/ws-1/drafts", () => HttpResponse.error()),
    );
    renderStep();
    await chooseTemplateAndAssignBoth();
    fireEvent.click(screen.getByRole("button", { name: "Create draft" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Can't reach the server",
      );
    });
  });

  it("calls onBack", async () => {
    const { onBack } = renderStep();
    await screen.findByRole("radiogroup");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(onBack).toHaveBeenCalled();
  });
});

describe("DescribeStep with a ZIP", () => {
  const zip = {
    id: "file-zip",
    displayName: "bundle.zip",
    detectedType: "zip" as const,
  };

  it("offers the ZIP as an input, next to the other files", async () => {
    renderStep("ltr", [...FILES, zip]);
    await chooseTemplate("Match orders with payments");

    fireEvent.click(screen.getByLabelText("Orders"));
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["orders.csv", "payments.csv", "bundle.zip"]);
  });

  it.each([
    [
      "COLUMNS_DIFFER",
      { columns: [["order_id"], ["payment_id"]] },
      messages.errors.operation.COLUMNS_DIFFER,
    ],
    ["ZIP_NO_TABLES", {}, messages.errors.operation.ZIP_NO_TABLES],
    ["PDF_TOO_MANY_PAGES", { pages: 1400, limit: 100 }, "1,400"],
  ])("says why it can't be read: %s", async (code, params, text) => {
    server.use(
      http.post("/api/v1/workspaces/:wsId/drafts", () =>
        HttpResponse.json(
          {
            status: 422,
            code: "VALIDATION_FAILED",
            title: "Invalid",
            errors: [{ path: "body.file_ids.0", code, params }],
          },
          { status: 422 },
        ),
      ),
    );
    renderStep("ltr", [...FILES, zip]);
    await chooseTemplate("Match orders with payments");
    assign("Orders", "bundle.zip");
    assign("Payments", "payments.csv");
    fireEvent.click(
      screen.getByRole("button", { name: messages.describe.createDraft }),
    );

    expect(
      await screen.findByText((content) => content.includes(text)),
    ).toBeTruthy();
  });
});
