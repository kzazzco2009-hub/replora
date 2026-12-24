import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import FilesPage from "../../src/app/[locale]/(app)/files/page";
import { listedFiles } from "../msw/handlers/files";
import { server } from "../msw/server";

const user = vi.hoisted(() => ({ role: "owner" }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: { memberships: [{ id: "ws-1", role: user.role }] },
  }),
}));

const shown = listedFiles.slice(0, 3);
const [first] = shown;
const list = "/api/v1/workspaces/ws-1/files";

/** A list that really loses a file when it is deleted. */
function serveFiles(initial = shown) {
  let files = initial;
  const deleted: string[] = [];
  server.use(
    http.get(list, () =>
      HttpResponse.json({ items: files, next_cursor: null }),
    ),
    http.delete(`${list}/:id`, ({ params }) => {
      deleted.push(String(params.id));
      files = files.filter((file) => file.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return deleted;
}

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  user.role = "owner";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("file cards ($dir)", ({ dir, locale, messages }) => {
  const t = messages.fileList;
  const named = (name: string) => t.deleteNamed.replace("{name}", name);

  function render_() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <FilesPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  const cards = () => screen.getByRole("list", { name: t.caption });
  const card = (name: string) =>
    within(cards()).getByRole("listitem", { name });

  async function show() {
    render_();
    await screen.findByRole("list", { name: t.caption });
  }

  it("shows the same files as the table, with the same details", async () => {
    serveFiles();
    await show();
    const table = screen.getByRole("table");
    const items = within(cards()).getAllByRole("listitem");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(items).toHaveLength(shown.length);
    expect(rows).toHaveLength(shown.length);

    for (const [index, file] of shown.entries()) {
      expect(card(file.display_name)).toBe(items[index]);
      const row = within(rows[index]);
      const item = within(items[index]);
      expect(row.getByText(file.display_name)).toBeTruthy();
      expect(item.getByText(file.display_name).tagName).toBe("BDI");
      const type = file.detected_type?.toUpperCase() ?? t.unknown;
      expect(item.getByText(type).querySelector("svg")).toBeTruthy();
      expect(item.getByText("1.5 KB").getAttribute("dir")).toBe("ltr");
      expect(items[index].querySelector("time")?.textContent).toBe(
        rows[index].querySelector("time")?.textContent,
      );
    }
  });

  it("shows cards below md and the table from md up", async () => {
    serveFiles();
    await show();
    expect(cards().className).toContain("md:hidden");
    const wrapper = screen.getByRole("table").closest('[role="region"]')!;
    expect(wrapper.parentElement!.className).toBe("hidden md:block");
    const name = within(cards()).getByText(first.display_name);
    expect(name.className).toContain("wrap-break-word");
    expect(name.className).not.toContain("wrap-anywhere");
  });

  it("deletes from a card, in both layouts", async () => {
    const deleted = serveFiles();
    await show();
    const button = within(card(first.display_name)).getByRole("button", {
      name: named(first.display_name),
    });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: t.deleteConfirm,
      }),
    );

    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(first.display_name);
    expect(deleted).toEqual([first.id]);
    await waitFor(() =>
      expect(
        screen.queryAllByRole("button", { name: named(first.display_name) }),
      ).toHaveLength(0),
    );
    expect(within(cards()).getAllByRole("listitem")).toHaveLength(
      shown.length - 1,
    );
  });

  it("returns focus to the card's button after cancelling", async () => {
    serveFiles();
    await show();
    const button = within(card(first.display_name)).getByRole("button");
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("gives a viewer cards with nothing to press", async () => {
    user.role = "viewer";
    serveFiles();
    await show();
    expect(within(cards()).queryByRole("button")).toBeNull();
  });

  it("has no card list when there are no files", async () => {
    serveFiles([]);
    render_();
    expect(await screen.findByText(t.empty)).toBeTruthy();
    expect(screen.queryByRole("list", { name: t.caption })).toBeNull();
  });
});
