import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import {
  LazyDescribeStep,
  loadDescribe,
} from "../../src/components/features/describe/lazy-describe";
import messages from "../../messages/en.json";

vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function renderLazy() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <LazyDescribeStep wsId="ws" files={[]} onBack={() => {}} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe("LazyDescribeStep", () => {
  it("shows a skeleton, then the step once its code has loaded", async () => {
    renderLazy();
    expect(
      screen.getByLabelText(messages.newRunWizard.stepDescribe),
    ).toBeTruthy();
    expect(
      await screen.findByRole(
        "button",
        { name: messages.describe.back },
        { timeout: 15_000 }, // the first import is slow on a busy machine
      ),
    ).toBeTruthy();
  }, 20_000);

  it("renders the step in the first frame when the code is already loaded", async () => {
    await loadDescribe();
    renderLazy();
    expect(
      screen.getByRole("button", { name: messages.describe.back }),
    ).toBeTruthy();
  });
});
