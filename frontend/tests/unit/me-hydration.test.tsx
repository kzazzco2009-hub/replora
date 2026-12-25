import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import FilesPage from "../../src/app/[locale]/(app)/files/page";
import RunsPage from "../../src/app/[locale]/(app)/runs/(list)/page";
import SettingsPage from "../../src/app/[locale]/(app)/settings/page";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import { meQueryKey, type Me } from "../../src/lib/api/use-me";

vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }));

const me = {
  id: "01937a5e-7f00-7000-8000-000000000601",
  display_name: "Dana",
  locale: "en",
  theme: "system",
  timezone: "Africa/Cairo",
  memberships: [{ id: "ws-1", role: "owner" }],
} as Me;

const pages = [
  { name: "settings", Page: SettingsPage },
  { name: "members", Page: MembersPage },
  { name: "files", Page: FilesPage },
  { name: "runs", Page: RunsPage },
];

function page(
  Page: () => React.ReactNode,
  locale: string,
  messages: typeof en,
  client: QueryClient,
) {
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={client}>
          <Page />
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
])("hydration with /auth/me cached (dir=$dir)", ({ locale, messages }) => {
  it.each(pages)("$name page matches the server markup", async ({ Page }) => {
    const html = renderToString(page(Page, locale, messages, newClient()));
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
      root = hydrateRoot(container, page(Page, locale, messages, cached), {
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

describe.each([
  { locale: "en", dir: "ltr", messages: en },
  { locale: "ar", dir: "rtl", messages: ar },
])(
  "client navigation with /auth/me cached (dir=$dir)",
  ({ locale, messages }) => {
    it.each(pages)("$name page renders at once", ({ Page }) => {
      const cached = newClient();
      cached.setQueryData(meQueryKey, me);
      const { container } = render(page(Page, locale, messages, cached));
      expect(container.querySelector("h1")).not.toBeNull();
    });
  },
);
