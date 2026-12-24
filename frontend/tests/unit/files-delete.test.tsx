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

const [first, second] = listedFiles;
const list = "/api/v1/workspaces/ws-1/files";

/** A list that really loses a file when it is deleted. */
function serveFiles() {
  let files = [first, second];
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
] as const)("deleting a file ($dir)", ({ dir, locale, messages }) => {
  const t = messages.fileList;
  const named = (name: string) => t.deleteNamed.replace("{name}", name);

  async function show() {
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
    await screen.findByRole("rowheader", { name: first.display_name });
  }

  async function ask() {
    const button = within(screen.getByRole("table")).getByRole("button", {
      name: named(first.display_name),
    });
    button.focus();
    fireEvent.click(button);
    return { button, dialog: await screen.findByRole("dialog") };
  }

  it("asks first, and cancelling or Escape deletes nothing", async () => {
    const deleted = serveFiles();
    await show();
    const { button, dialog } = await ask();
    expect(within(dialog).getByText(first.display_name)).toBeTruthy();
    expect(within(dialog).getByText(t.deleteBody)).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(deleted).toEqual([]);
  });

  it("deletes after confirming and moves focus to the result", async () => {
    const deleted = serveFiles();
    await show();
    const { dialog } = await ask();
    fireEvent.click(
      within(dialog).getByRole("button", { name: t.deleteConfirm }),
    );
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(first.display_name);
    expect(deleted).toEqual([first.id]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.queryByRole("button", { name: named(first.display_name) }),
    ).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(status);
  });

  it("keeps the dialog open with the reason when it fails", async () => {
    serveFiles();
    server.use(
      http.delete(`${list}/:id`, () =>
        HttpResponse.json(
          { status: 403, code: "PERMISSION_DENIED", title: "Forbidden" },
          { status: 403 },
        ),
      ),
    );
    await show();
    const { dialog } = await ask();
    fireEvent.click(
      within(dialog).getByRole("button", { name: t.deleteConfirm }),
    );
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain(
      messages.errors.problem.PERMISSION_DENIED,
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("offers a viewer nothing to delete", async () => {
    user.role = "viewer";
    serveFiles();
    await show();
    expect(
      screen.queryByRole("button", { name: named(first.display_name) }),
    ).toBeNull();
    expect(screen.queryByRole("columnheader", { name: t.actions })).toBeNull();
  });
});
