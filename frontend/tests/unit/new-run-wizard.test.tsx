import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewRunWizard } from "../../src/components/features/new-run/new-run-wizard";
import messages from "../../messages/en.json";
import type { UploadedFile } from "../../src/lib/api/upload";
import { sampleFiles } from "../msw/handlers/files";
import { setScenario } from "../msw/scenarios";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

vi.mock("next/navigation", () => import("./live-search-params"));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let restorePolyfills: () => void;

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
  window.history.replaceState(null, "", "/en/new-run");
});

afterEach(() => {
  restorePolyfills();
});

function renderWizard(initialFiles?: UploadedFile[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <NewRunWizard wsId="ws-1" initialFiles={initialFiles} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const template = () =>
  screen.findByRole<HTMLInputElement>("radio", {
    name: /Match orders with payments/,
  });

/** Uploads `orders.csv`, goes to Describe and assigns it to the Orders input. */
async function chooseOrders() {
  setScenario("files_complete", "ready");
  pickFiles([
    new File([new Uint8Array(10)], "orders.csv", { type: "text/csv" }),
  ]);
  await waitFor(() =>
    expect(button("Next: Choose the task").hasAttribute("disabled")).toBe(
      false,
    ),
  );
  fireEvent.click(button("Next: Choose the task"));
  fireEvent.click(await template());
  fireEvent.click(screen.getByLabelText("Orders"));
  fireEvent.click(screen.getByRole("option", { name: "orders.csv" }));
}

function pickFiles(files: File[]) {
  const input = document.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files } });
}

describe("NewRunWizard", () => {
  it("starts on Upload, with Next disabled until a file is ready", async () => {
    setScenario("files_complete", "ready");
    renderWizard();
    await waitFor(() => screen.getByText(/Up to 10 files/));

    const next = screen.getByRole("button", { name: "Next: Choose the task" });
    expect(next.hasAttribute("disabled")).toBe(true);

    pickFiles([
      new File([new Uint8Array(10)], "orders.csv", { type: "text/csv" }),
    ]);

    await waitFor(() => expect(next.hasAttribute("disabled")).toBe(false));
  });

  it("carries the ready file over to Describe as a file-assignment option", async () => {
    setScenario("files_complete", "ready");
    renderWizard();
    await waitFor(() => screen.getByText(/Up to 10 files/));
    pickFiles([
      new File([new Uint8Array(10)], "orders.csv", { type: "text/csv" }),
    ]);
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Next: Choose the task" })
          .hasAttribute("disabled"),
      ).toBe(false),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Next: Choose the task" }),
    );

    fireEvent.click(
      await screen.findByRole("radio", {
        name: /Match orders with payments/,
      }),
    );
    fireEvent.click(screen.getByLabelText("Orders"));
    expect(screen.getByRole("option", { name: "orders.csv" })).toBeTruthy();
  });

  it("going back to Upload keeps the uploaded file in the list", async () => {
    setScenario("files_complete", "ready");
    renderWizard();
    await waitFor(() => screen.getByText(/Up to 10 files/));
    pickFiles([
      new File([new Uint8Array(10)], "orders.csv", { type: "text/csv" }),
    ]);
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Next: Choose the task" })
          .hasAttribute("disabled"),
      ).toBe(false),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Next: Choose the task" }),
    );
    await screen.findByRole("radiogroup");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(await screen.findByText("orders.csv")).toBeTruthy();
  });

  it("puts the step in the URL and keeps the choices through Back", async () => {
    renderWizard();
    await chooseOrders();
    expect(window.location.search).toBe("?step=describe");

    fireEvent.click(button("Back"));
    expect(window.location.search).toBe("?step=upload");
    fireEvent.click(button("Next: Choose the task"));

    expect((await template()).checked).toBe(true);
    expect(screen.getByLabelText("Orders").textContent).toBe("orders.csv");
  });

  it("drops an assignment whose file was removed", async () => {
    window.history.replaceState(null, "", "?step=upload");
    renderWizard([sampleFiles[1]]);
    await chooseOrders();
    fireEvent.click(button("Back"));

    fireEvent.click(button("Remove orders.csv"));
    fireEvent.click(button("Next: Choose the task"));

    await template();
    expect(screen.getByLabelText("Orders").textContent).toBe(
      messages.describe.selectFile,
    );
    expect(button("Create draft").hasAttribute("disabled")).toBe(true);
  });

  it("shows Upload when the URL asks for a step with no files", async () => {
    window.history.replaceState(null, "", "?step=describe");
    renderWizard();

    expect(button("Next: Choose the task")).toBeTruthy();
    await waitFor(() => expect(window.location.search).toBe("?step=upload"));
  });

  it("keeps the other parameters when it sets the step", async () => {
    window.history.replaceState(null, "", "?sampleFileIds=a");
    renderWizard([sampleFiles[0]]);

    await waitFor(() =>
      expect(window.location.search).toBe("?sampleFileIds=a&step=describe"),
    );
  });

  it("never overwrites a URL it has not rendered yet", async () => {
    window.history.replaceState(null, "", "?step=upload");
    renderWizard();
    await chooseOrders();
    fireEvent.click(button("Back"));
    // A click's `pushState` lands before Next re-renders with the new params.
    History.prototype.pushState.call(
      window.history,
      null,
      "",
      "?step=describe",
    );

    // Removing the only file changes the step this render would write.
    fireEvent.click(button("Remove orders.csv"));

    expect(window.location.search).toBe("?step=describe");
  });
});
