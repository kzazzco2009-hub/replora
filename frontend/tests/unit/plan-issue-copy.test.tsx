import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { IssueMessage } from "../../src/components/features/run-review/run-plan";
import { ApiError } from "../../src/lib/api/problem";
import { runErrorMessages } from "../../src/lib/api/runs";

/** The list a refused plan shows, as the draft and approval screens build it. */
function Refusal() {
  const t = useTranslations();
  const error = new ApiError({
    type: "about:blank",
    title: "DRAFT_INVALID",
    status: 422,
    code: "DRAFT_INVALID",
    correlation_id: "corr-1",
    errors: [{ path: "nodes/2/params/key", code: "PARAM_INVALID", params: {} }],
  });
  return runErrorMessages(error).map((message) => (
    <p key={message.messageKey}>{t(message.messageKey)}</p>
  ));
}

describe.each([
  {
    locale: "en",
    messages: en,
    list: "\u2068order_id\u2069 and \u2068amount\u2069",
  },
  {
    locale: "ar",
    messages: ar,
    list: "\u2068order_id\u2069 و\u2068amount\u2069",
  },
] as const)("plan issue copy ($locale)", ({ locale, messages, list }) => {
  const show = (children: React.ReactNode) =>
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          {children}
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );

  it("names the columns a new file is missing", () => {
    show(
      <IssueMessage
        issue={{
          code: "INPUT_COLUMNS_MISSING",
          path: "inputs/0",
          params: { input: "left_file", missing: ["order_id", "amount"] },
        }}
      />,
    );
    expect(
      screen.getByText(
        messages.errors.run.INPUT_COLUMNS_MISSING.replace(
          "{missingText}",
          list,
        ),
      ),
    ).toBeTruthy();
  });

  it("explains a refused plan instead of calling a value invalid", () => {
    show(<Refusal />);
    expect(
      screen.getByText(messages.errors.workflow.PARAM_INVALID),
    ).toBeTruthy();
    expect(screen.queryByText(messages.errors.validation.INVALID)).toBeNull();
  });
});
