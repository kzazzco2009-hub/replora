import type { Page } from "@playwright/test";

/** Deletes the newest file of that name, as another tab would. */
export async function deleteFile(page: Page, name: string) {
  await page.evaluate(async (name) => {
    const me = await (await fetch("/api/v1/auth/me")).json();
    const files = `/api/v1/workspaces/${me.memberships[0].id}/files`;
    const { items } = await (await fetch(files)).json();
    const file = items.find(
      (item: { display_name: string }) => item.display_name === name,
    );
    const csrf = /replora_csrf=([^;]+)/.exec(document.cookie)![1];
    const response = await fetch(`${files}/${file.id}`, {
      method: "DELETE",
      headers: { "X-CSRF-Token": csrf },
    });
    if (!response.ok) throw new Error(`delete: ${response.status}`);
  }, name);
}
