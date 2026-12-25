import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { UploadStep } from "../../src/components/features/upload/upload-step";

vi.mock("@/lib/api/upload", () => ({ useLimits: () => ({ data: undefined }) }));

it("takes the files picked in the server's HTML before the page is ready", async () => {
  const addFiles = vi.fn();
  const page = (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <UploadStep
          items={[]}
          duplicates={[]}
          addFiles={addFiles}
          removeItem={vi.fn()}
          retryItem={vi.fn()}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  const container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = renderToString(page);
  const picked = new File(["a"], "orders.csv");
  Object.defineProperty(container.querySelector("input"), "files", {
    value: [picked],
  });

  await act(async () => {
    hydrateRoot(container, page);
  });

  expect(addFiles).toHaveBeenCalledExactlyOnceWith([picked], undefined);
});
