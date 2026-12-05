import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import WorkflowDetailPage from "../../src/app/[locale]/(app)/workflows/[workflowId]/page";

it.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("the detail route renders its heading ($dir)", (c) => {
  render(
    <div dir={c.dir}>
      <NextIntlClientProvider locale={c.locale} messages={c.messages}>
        <WorkflowDetailPage />
      </NextIntlClientProvider>
    </div>,
  );
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: c.messages.workflowDetail.heading,
    }),
  ).toBeTruthy();
});
