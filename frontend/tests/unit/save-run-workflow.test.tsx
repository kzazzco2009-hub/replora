import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { ResultsPage } from "../../src/app/[locale]/(app)/runs/[runId]/results/results-page";
import { SaveRunWorkflow } from "../../src/components/features/results/save-run-workflow";
import type { Run } from "../../src/lib/api/runs";
import type { Workflow } from "../../src/lib/api/workflows";
import { RUN_ID, run } from "../msw/handlers/runs";
import { listedWorkflows } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const params = vi.hoisted(() => ({ runId: "" }));
/** `role` is the one in ws-1; `otherRole` adds a membership listed before it. */
const me = vi.hoisted(() => ({ role: "owner", otherRole: "" }));
vi.mock("next/navigation", () => ({
  useParams: () => params,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => {
    const other = me.otherRole ? [{ id: "ws-2", role: me.otherRole }] : [];
    return { data: { memberships: [...other, { id: "ws-1", role: me.role }] } };
  },
}));

const DRAFT_ID = "01937a5e-7f00-7000-8000-000000000501";
const OTHER_RUN = "01937a5e-7f00-7000-8000-000000000402";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const workflows = "/api/v1/workspaces/ws-1/workflows";
const created = { ...listedWorkflows[0], name: "Month end" };

const finished: Run = { ...run, state: "SUCCEEDED", draft_id: DRAFT_ID };
const serveRun = (patch: Partial<Run> = {}) =>
  server.use(
    http.get("/api/v1/workspaces/ws-1/runs/:id", ({ params }) =>
      HttpResponse.json({ ...finished, id: params.id, ...patch }),
    ),
  );

/** What the server holds: the workflow saved from each run. */
const savedFrom = new Map<string, Workflow>();
/** The query of every "was this run saved?" lookup. */
let lookups: Record<string, string>[] = [];

/** Every save sent; answers `created` unless a later handler does. */
function recordSaves() {
  const sent: { key: string; body: unknown }[] = [];
  const record = async (request: Request) =>
    sent.push({
      key: request.headers.get("Idempotency-Key") ?? "",
      body: await request.json(),
    });
  server.use(
    http.post(workflows, async ({ request }) => {
      await record(request);
      const { body } = sent[sent.length - 1];
      savedFrom.set((body as { run_id: string }).run_id, created);
      return HttpResponse.json(created, { status: 201 });
    }),
  );
  /** Fails the next save only. */
  const failOnce = (response: () => Response) =>
    server.use(
      http.post(
        workflows,
        async ({ request }) => {
          await record(request);
          return response();
        },
        { once: true },
      ),
    );
  return { sent, failOnce };
}

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  localStorage.clear();
  savedFrom.clear();
  lookups = [];
  params.runId = RUN_ID;
  me.role = "owner";
  me.otherRole = "";
  serveRun();
  server.use(
    http.get(workflows, ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams);
      lookups.push(query);
      const found = savedFrom.get(query.run_id);
      return HttpResponse.json({
        items: found ? [found] : [],
        next_cursor: null,
      });
    }),
  );
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("save a run as a workflow ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.saveWorkflow;
  const action = () => screen.queryByRole("button", { name: labels.action });
  const link = () => screen.findByRole("link", { name: labels.openWorkflow });

  function show(page = <ResultsPage />) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <StrictMode>
        <div dir={dir}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <QueryClientProvider client={client}>{page}</QueryClientProvider>
          </NextIntlClientProvider>
        </div>
      </StrictMode>,
    );
  }
  /** The title shows at once, so "loaded" is the loading skeleton going away. */
  const loaded = () =>
    waitFor(() =>
      expect(screen.queryByLabelText(messages.results.loading)).toBeNull(),
    );

  /** The confirmation (the results table has live regions too). */
  const confirmed = () =>
    waitFor(() =>
      expect(
        screen.getAllByRole("status").map((region) => region.textContent),
      ).toContain(`${labels.saved} Month end`),
    );

  /** The button, once it is known that the run is not saved yet. */
  async function ready() {
    const button = await screen.findByRole<HTMLButtonElement>("button", {
      name: labels.action,
    });
    await waitFor(() => expect(button.disabled).toBe(false));
    return button;
  }

  async function open(name = "Month end") {
    const button = await ready();
    button.focus();
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: labels.title });
    const field = within(dialog).getByRole("textbox", { name: labels.name });
    fireEvent.change(field, { target: { value: name } });
    const save = within(dialog).getByRole("button", { name: labels.save });
    return { button, dialog, field, save };
  }
  const alert = async (dialog: HTMLElement, text: string) =>
    waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toBe(text),
    );

  it.each([
    ["SUCCEEDED", {}, true],
    ["PARTIAL", { state: "PARTIAL" }, true],
    ["FAILED", { state: "FAILED" }, false],
    ["no draft_id", { draft_id: null }, false],
    [
      "already from a workflow",
      { definition: { ...run.definition, workflow_version: 1 } },
      false,
    ],
  ] as const)("offers it by run: %s", async (_, patch, offered) => {
    serveRun(patch);
    show();
    await loaded();
    expect(action() !== null).toBe(offered);
  });

  it.each(["owner", "admin", "member"])("offers it to a %s", async (role) => {
    me.role = role;
    show();
    await loaded();
    expect(action()).not.toBeNull();
  });

  it("does not offer it to a viewer", async () => {
    me.role = "viewer";
    show();
    await loaded();
    expect(action()).toBeNull();
    expect(
      screen.queryByRole("link", { name: labels.openWorkflow }),
    ).toBeNull();
  });

  it.each([
    ["owner", "viewer", false],
    ["viewer", "owner", true],
  ])(
    "reads the role of this workspace: %s elsewhere, %s here",
    (otherRole, role, offered) => {
      Object.assign(me, { otherRole, role });
      show(<SaveRunWorkflow wsId="ws-1" runId={RUN_ID} draftId={DRAFT_ID} />);
      expect(action() !== null).toBe(offered);
    },
  );

  it("shows a viewer the workflow already saved from the run, read-only", async () => {
    me.role = "viewer";
    savedFrom.set(RUN_ID, created);
    show();
    await loaded();
    expect((await link()).getAttribute("href")).toBe(
      `/${locale}/workflows/${created.id}`,
    );
    await confirmed();
    expect(action()).toBeNull();
  });

  it("saves the run once, confirms with a link and stays saved on reload", async () => {
    const { sent } = recordSaves();
    show();
    const { save } = await open("  Month end ");
    fireEvent.click(save);
    fireEvent.click(save);
    const opened = await link();
    expect(opened.getAttribute("href")).toBe(
      `/${locale}/workflows/${created.id}`,
    );
    await waitFor(() => expect(document.activeElement).toBe(opened));
    expect(screen.queryByRole("dialog")).toBeNull();
    await confirmed();
    expect(action()).toBeNull();
    expect(sent).toEqual([
      {
        key: expect.stringMatching(UUID),
        body: { name: "Month end", draft_id: DRAFT_ID, run_id: RUN_ID },
      },
    ]);

    // A reload asks the server again; the browser keeps nothing.
    cleanup();
    show();
    await link();
    await confirmed();
    expect(action()).toBeNull();
    expect(localStorage).toHaveLength(0);
  });

  it("asks the server about this run, and holds the button until it answers", async () => {
    show();
    expect(
      (
        await screen.findByRole<HTMLButtonElement>("button", {
          name: labels.action,
        })
      ).disabled,
    ).toBe(true);
    await ready();
    expect(lookups.at(-1)).toEqual({ run_id: RUN_ID, limit: "1" });
  });

  it("offers it again once the saved workflow is deleted", async () => {
    savedFrom.set(RUN_ID, created);
    show();
    await link();
    expect(action()).toBeNull();

    // The API leaves deleted workflows out of the list.
    savedFrom.delete(RUN_ID);
    cleanup();
    show();
    await ready();
    expect(
      screen.queryByRole("link", { name: labels.openWorkflow }),
    ).toBeNull();
  });

  it("still offers saving when the lookup fails", async () => {
    server.use(http.get(workflows, () => HttpResponse.error()));
    show();
    await ready();
  });

  it("gives another run of the same draft its own key and run_id", async () => {
    const { sent } = recordSaves();
    for (const runId of [RUN_ID, OTHER_RUN]) {
      params.runId = runId;
      show();
      fireEvent.click((await open()).save);
      await link();
      cleanup();
    }
    expect(sent.map(({ body }) => body)).toEqual([
      expect.objectContaining({ run_id: RUN_ID }),
      expect.objectContaining({ run_id: OTHER_RUN }),
    ]);
    expect(sent[0].key).not.toBe(sent[1].key);
  });

  it("keeps the key through a network error and a reopened dialog", async () => {
    const { sent, failOnce } = recordSaves();
    show();
    const first = await open();
    failOnce(() => HttpResponse.error());
    fireEvent.click(first.save);
    await alert(first.dialog, messages.errors.network);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(first.button));
    fireEvent.click((await open()).save);
    await link();
    expect(sent).toHaveLength(2);
    expect(sent[1].key).toBe(sent[0].key);
  });

  const problem = (status: number, code: string) => () =>
    HttpResponse.json(
      { type: "about:blank", title: "x", status, code, detail: "internal" },
      { status, headers: { "Content-Type": "application/problem+json" } },
    );

  it("says the run is gone on a 404", async () => {
    const { failOnce } = recordSaves();
    show();
    const { dialog, save } = await open();
    failOnce(problem(404, "NOT_FOUND"));
    fireEvent.click(save);
    await alert(dialog, labels.runGone);
  });

  it("explains a key mismatch and takes a new key", async () => {
    const { sent, failOnce } = recordSaves();
    show();
    const { dialog, save } = await open();
    failOnce(problem(409, "IDEMPOTENCY_KEY_MISMATCH"));
    fireEvent.click(save);
    await alert(dialog, labels.keyMismatch);
    fireEvent.click(save);
    await link();
    expect(sent[1].key).not.toBe(sent[0].key);
  });

  it("marks the name field on a 422", async () => {
    setScenario("workflows_create", "BAD_NAME");
    show();
    const { dialog, field, save } = await open();
    fireEvent.click(save);
    await alert(dialog, messages.errors.problem.VALIDATION_FAILED);
    expect(field.getAttribute("aria-invalid")).toBe("true");
  });
});
