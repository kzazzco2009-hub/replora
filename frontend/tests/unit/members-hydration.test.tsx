import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import { meQueryKey, type Me } from "../../src/lib/api/use-me";

const me = {
  id: "01937a5e-7f00-7000-8000-000000000601",
  memberships: [{ id: "ws-1", role: "owner" }],
} as Me;

function page(locale: string, messages: typeof en, client: QueryClient) {
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={client}>
          <MembersPage />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>
  );
}

function newClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
}

afterEach(() => vi.restoreAllMocks());

/**
 * The shell's UserMenu sits outside the route's Suspense boundary, hydrates
 * first and fetches /auth/me; the page can hydrate after that. Its first
 * client render must still match the server's (which never has the data).
 */
describe.each([
  { locale: "en", dir: "ltr", messages: en },
  { locale: "ar", dir: "rtl", messages: ar },
])("MembersPage hydration (dir=$dir)", ({ locale, messages }) => {
  it("matches the server markup when /auth/me is already cached", async () => {
    const html = renderToString(page(locale, messages, newClient()));
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);

    const logged = vi.spyOn(console, "error");
    const warned = vi.spyOn(console, "warn");
    const recovered: unknown[] = [];
    const cached = newClient();
    cached.setQueryData(meQueryKey, me);

    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, page(locale, messages, cached), {
        onRecoverableError: (error) => recovered.push(error),
      });
    });

    expect(recovered).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
    expect(warned).not.toHaveBeenCalled();
    expect(container.querySelector("h1")).not.toBeNull();
    act(() => root.unmount());
    container.remove();
  });
});
