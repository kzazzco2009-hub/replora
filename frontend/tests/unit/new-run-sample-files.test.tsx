import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewRunPage } from "../../src/app/[locale]/(app)/new-run/new-run-page";
import en from "../../messages/en.json";
import { sampleFiles } from "../msw/handlers/files";
import { setScenario } from "../msw/scenarios";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ data: { memberships: [{ id: "ws-1" }] } }),
}));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let restorePolyfills: () => void;

beforeEach(() => {
  searchParams = new URLSearchParams();
  restorePolyfills = installSelectJsdomPolyfills();
});

afterEach(() => {
  restorePolyfills();
});

function renderPage() {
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

async function chooseTemplate() {
  fireEvent.click(
    await screen.findByRole("radio", { name: /Match orders with payments/ }),
  );
}

describe("new-run page: sample-file preselection", () => {
  it("starts at Upload when sampleFileIds is absent (default unchanged)", async () => {
    renderPage();

    expect(await screen.findByText(en.upload.dropHint)).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("skips to Describe with the resolved sample files when the ids are valid", async () => {
    searchParams = new URLSearchParams({
      sampleFileIds: sampleFiles.map((file) => file.id).join(","),
    });
    renderPage();
    await chooseTemplate();

    // Their names say which is which, so both inputs are already filled in.
    for (const [index, input] of ["Orders", "Payments"].entries()) {
      expect(screen.getByLabelText(input).textContent).toContain(
        sampleFiles[index].display_name,
      );
    }
  });

  it("drops anything that isn't a UUID and caps extra ids at the sample count", async () => {
    searchParams = new URLSearchParams({
      sampleFileIds: `not-a-uuid,${sampleFiles[0].id},${sampleFiles[1].id},00000000-0000-0000-0000-000000000000`,
    });
    renderPage();
    await chooseTemplate();

    // A file already used by another input is not offered, so no other option is left.
    fireEvent.click(screen.getByLabelText("Orders"));
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([sampleFiles[0].display_name]);
  });

  it("falls back to Upload when a sample file fails to load", async () => {
    setScenario("files_get", "NOT_FOUND");
    searchParams = new URLSearchParams({ sampleFileIds: sampleFiles[0].id });
    renderPage();

    expect(await screen.findByText(en.upload.dropHint)).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
