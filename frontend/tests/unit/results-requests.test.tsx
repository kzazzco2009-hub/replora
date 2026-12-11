import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import { RunResults } from "../../src/components/features/results/run-results";
import { artifact } from "../msw/handlers/results";
import { RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ data: { memberships: [{ id: "ws-1", role: "viewer" }] } }),
}));

const path = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;
const key = ["outputs", { wsId: "ws-1", runId: RUN_ID }];

function serve(
  state: string,
  { runAfter = 0 as number | "infinite", outputsAfter = 0 } = {},
) {
  const outputs = vi.fn(async () => {
    await delay(outputsAfter);
    return HttpResponse.json([{ ...artifact, format: "json" }]);
  });
  server.use(
    http.get(path, async () => {
      await delay(runAfter);
      return HttpResponse.json({ ...run, state, draft_id: null });
    }),
    http.get(`${path}/outputs`, outputs),
  );
  return outputs;
}

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <QueryClientProvider client={client}>
        <RunResults wsId="ws-1" runId={RUN_ID} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  return client;
}

describe("results requests", () => {
  it("asks for the outputs beside the run, not after it", async () => {
    const outputs = serve("SUCCEEDED", { runAfter: "infinite" });
    show();
    await vi.waitFor(() => expect(outputs).toHaveBeenCalled());
  });

  it("asks for them once", async () => {
    const outputs = serve("SUCCEEDED", { runAfter: 30 });
    show();
    await screen.findByText(artifact.name);
    expect(outputs).toHaveBeenCalledTimes(1);
  });

  // The API lists what a running run has made so far.
  it.each([
    ["before", 0],
    ["after", 60],
  ])(
    "keeps no list of an unfinished run that arrives %s the run",
    async (_, outputsAfter) => {
      serve("RUNNING", { runAfter: 30, outputsAfter });
      const client = show();
      await screen.findByText(en.results.notReady);
      await delay(100);
      expect(client.getQueryData(key)).toBeUndefined();
    },
  );
});
