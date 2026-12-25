import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewRunPage } from "../../src/app/[locale]/(app)/new-run/new-run-page";
import {
  readWizardState,
  writeWizardState,
  type WizardState,
} from "../../src/lib/wizard-state";
import en from "../../messages/en.json";
import { DRAFT_OK } from "../msw/handlers/drafts";
import { sampleFiles } from "../msw/handlers/files";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

const push = vi.fn();
vi.mock("next/navigation", () => import("./live-search-params"));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ data: { memberships: [{ id: "ws-1" }] } }),
}));

const [orders, payments] = sampleFiles;
const saved: WizardState = {
  fileIds: [orders.id, payments.id],
  templateId: "reconcile",
  assignments: { 0: orders.id, 1: payments.id },
  draftId: null,
};

let restorePolyfills: () => void;

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
  sessionStorage.clear();
});

afterEach(() => {
  restorePolyfills();
  vi.restoreAllMocks();
});

/** A fresh page load at `search`, as after a refresh. */
function load(search = "") {
  window.history.replaceState(null, "", `/en/new-run${search}`);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <QueryClientProvider client={client}>
        <NewRunPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const template = () =>
  screen.findByRole<HTMLInputElement>("radio", {
    name: /Match orders with payments/,
  });
const createdHeading = () =>
  screen.findByRole("heading", { name: en.describe.draftCreatedHeading });

describe("new-run wizard state", () => {
  it("restores files, template and assignments after a refresh", async () => {
    writeWizardState("ws-1", saved);
    load("?step=describe");

    expect((await template()).checked).toBe(true);
    expect(screen.getByLabelText("Orders").textContent).toBe("orders.csv");
    expect(screen.getByLabelText("Payments").textContent).toBe("payments.json");
    expect(window.location.search).toBe("?step=describe");
  });

  it("keeps the choices through the wizard's Back, and saves ids only", async () => {
    writeWizardState("ws-1", saved);
    load("?step=describe");
    await template();

    fireEvent.click(button(en.describe.back));
    expect(window.location.search).toBe("?step=upload");
    expect(screen.getByText("orders.csv")).toBeTruthy();
    fireEvent.click(button(en.newRunWizard.next));

    expect((await template()).checked).toBe(true);
    expect(readWizardState("ws-1")).toEqual(saved);
    expect(JSON.stringify(sessionStorage)).not.toContain("orders.csv");
  });

  it("drops an assignment whose file was removed", async () => {
    writeWizardState("ws-1", saved);
    load("?step=upload");

    fireEvent.click(
      await screen.findByRole("button", { name: "Remove payments.json" }),
    );
    fireEvent.click(button(en.newRunWizard.next));

    await template();
    expect(screen.getByLabelText("Orders").textContent).toBe("orders.csv");
    expect(screen.getByLabelText("Payments").textContent).toBe(
      en.describe.selectFile,
    );
    expect(button(en.describe.createDraft).hasAttribute("disabled")).toBe(true);
  });

  it("leaves out a saved id the API no longer has", async () => {
    writeWizardState("ws-1", {
      ...saved,
      fileIds: [orders.id, "gone"],
      draftId: DRAFT_OK.id,
    });
    load("?step=draft");

    await template();
    expect(readWizardState("ws-1")?.fileIds).toEqual([orders.id]);
    expect(readWizardState("ws-1")?.draftId).toBeNull();
  });

  it("starts at Upload when no saved file is left", async () => {
    setScenario("files_get", "NOT_FOUND");
    writeWizardState("ws-1", saved);
    load("?step=describe");

    expect(await screen.findByText(en.upload.dropHint)).toBeTruthy();
    await waitFor(() => expect(window.location.search).toBe("?step=upload"));
  });

  it("leads back to the created draft after a refresh", async () => {
    writeWizardState("ws-1", saved);
    const first = load("?step=describe");
    await template();
    fireEvent.click(button(en.describe.createDraft));
    await createdHeading();
    await waitFor(() => expect(window.location.search).toBe("?step=draft"));
    first.unmount();

    load("?step=draft");

    expect(await createdHeading()).toBeTruthy();
    // The saved draft is back, ready to review; its id is not shown (P11 C-13).
    expect(button(en.describe.review)).toBeTruthy();
    expect(screen.queryByText(DRAFT_OK.id)).toBeNull();
  });

  it("opens the step settings of a created draft without crashing", async () => {
    // The wizard caches the created draft; the settings read the same draft with its ETag.
    const withStep = {
      ...DRAFT_OK,
      definition: {
        ...DRAFT_OK.definition,
        nodes: [
          {
            id: "compare",
            operation: { id: "compare", version: 1 },
            params: {},
          },
        ],
      },
    };
    server.use(
      http.post("/api/v1/workspaces/:ws_id/drafts", () =>
        HttpResponse.json(withStep, {
          status: 201,
          headers: { ETag: '"v1"' },
        }),
      ),
      http.get("/api/v1/workspaces/:ws_id/drafts/:draft_id", () =>
        HttpResponse.json(withStep, { headers: { ETag: '"v1"' } }),
      ),
      http.get("/api/v1/operations", () =>
        HttpResponse.json([
          {
            id: "compare",
            version: 1,
            title_key: "operations.compare.title",
            inputs: [],
            outputs: [],
            params_schema: { properties: { key: { type: "string" } } },
          },
        ]),
      ),
    );
    writeWizardState("ws-1", saved);
    load("?step=describe");
    await template();
    fireEvent.click(button(en.describe.createDraft));

    expect(await screen.findByText(en.describe.params.title)).toBeTruthy();
    expect(await createdHeading()).toBeTruthy();
  });

  it("falls back to Describe when the draft is gone", async () => {
    setScenario("drafts_get", "NOT_FOUND");
    writeWizardState("ws-1", { ...saved, draftId: DRAFT_OK.id });
    load("?step=draft");

    expect((await template()).checked).toBe(true);
    await waitFor(() => expect(window.location.search).toBe("?step=describe"));
  });

  it("forgets the wizard once the run is created", async () => {
    writeWizardState("ws-1", { ...saved, draftId: DRAFT_OK.id });
    load("?step=draft");
    await createdHeading();

    fireEvent.click(button(en.describe.review));

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(readWizardState("ws-1")).toBeNull();
  });

  it("starts over on the bare page, and ignores another workspace's entry", async () => {
    writeWizardState("ws-1", saved);
    const first = load();
    expect(await screen.findByText(en.upload.dropHint)).toBeTruthy();
    expect(screen.queryByText("orders.csv")).toBeNull();
    first.unmount();

    sessionStorage.clear();
    writeWizardState("ws-2", saved);
    load("?step=describe");

    expect(await screen.findByText(en.upload.dropHint)).toBeTruthy();
    expect(screen.queryByText("orders.csv")).toBeNull();
  });

  it("works with storage blocked or unreadable", async () => {
    sessionStorage.setItem("replora.new-run.ws-1", "{not json");
    expect(readWizardState("ws-1")).toBeNull();
    for (const method of ["getItem", "setItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
    }

    load("?step=describe");

    expect(await screen.findByText(en.upload.dropHint)).toBeTruthy();
  });
});
