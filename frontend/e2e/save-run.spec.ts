import { expect, test, type Locator, type Page } from "@playwright/test";
import { missingFocusIndicator, violations } from "./support/a11y";
import { steps } from "./support/flow";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

test.describe.configure({ timeout: 120_000 });
test.beforeEach(clearRateLimits);

interface Definition {
  workflow_id?: string | null;
  workflow_version?: number | null;
  nodes: { id: string; params: Record<string, unknown> }[];
}

/** The definition without what saving pins into it. */
const unpinned = ({ nodes, ...rest }: Definition) => ({
  ...rest,
  nodes,
  workflow_id: null,
  workflow_version: null,
});

async function get<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(`/api/v1${path}`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as T;
}

/** Changes the draft after its run, so "what ran" and "the draft now" differ. */
async function editDraft(page: Page, path: string): Promise<number> {
  return page.evaluate(async (url) => {
    const draft = await fetch(url);
    const { definition } = (await draft.json()) as { definition: Definition };
    definition.nodes.find((node) => node.id === "compare")!.params.key =
      "amount";
    const csrf = /replora_csrf=([^;]+)/.exec(document.cookie)?.[1] ?? "";
    const patched = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "If-Match": draft.headers.get("ETag") ?? "",
        "X-CSRF-Token": csrf,
      },
      body: JSON.stringify({ definition }),
    });
    return patched.status;
  }, `/api/v1${path}`);
}

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 40; step++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the target");
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const locale of ["en", "ar"] as const) {
  test(`save a finished run as a workflow, keyboard only at 320 px (${locale})`, async ({
    page,
  }) => {
    const t = translator(locale);
    const go = steps(page, locale);
    await go.open();
    await go.upload();
    await go.describe();
    await go.draft();
    await go.review();
    await go.approve();
    await go.results();

    const runId = /\/runs\/([^/?#]+)/.exec(page.url())![1];
    const me = await get<{ memberships: { id: string }[] }>(page, "/auth/me");
    const ws = `/workspaces/${me.memberships[0].id}`;
    const ran = await get<{ draft_id: string; definition: Definition }>(
      page,
      `${ws}/runs/${runId}`,
    );
    expect(await editDraft(page, `${ws}/drafts/${ran.draft_id}`)).toBe(200);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.reload();
    const action = page.getByRole("button", {
      name: t("saveWorkflow.action"),
    });
    // Disabled, and so skipped by Tab, until the API says the run is not saved yet.
    await expect(action).toBeEnabled();
    await tabTo(page, action);
    expect(await missingFocusIndicator(page)).toBeNull();

    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: t("saveWorkflow.title") });
    const field = dialog.getByRole("textbox", {
      name: t("saveWorkflow.name"),
    });
    await expect(field).toBeFocused();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await violations(page)).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(action).toBeFocused();

    const name = `Month end ${locale} ${Date.now()}`;
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");

    const link = page.getByRole("link", {
      name: t("saveWorkflow.openWorkflow"),
    });
    const confirmation = page.getByRole("status").filter({ hasText: name });
    await expect(dialog).toBeHidden();
    await expect(confirmation).toContainText(t("saveWorkflow.saved"));
    await expect(link).toBeFocused();
    expect(await missingFocusIndicator(page)).toBeNull();
    await expect(action).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);

    await page.reload();
    await expect(confirmation).toContainText(t("saveWorkflow.saved"));
    await expect(link).toBeVisible();
    await expect(action).toHaveCount(0);

    await tabTo(page, link);
    await page.keyboard.press("Enter");
    // The first visit compiles the route under `next dev`.
    await expect(page).toHaveURL(/\/workflows\//, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name })).toBeVisible();
    const id = /\/workflows\/([^/?#]+)/.exec(page.url())![1];
    const version = await get<{ definition: Definition }>(
      page,
      `${ws}/workflows/${id}/versions/1`,
    );
    expect(unpinned(version.definition)).toEqual(unpinned(ran.definition));

    await page.goto(`/${locale}/workflows`);
    await expect(page.getByRole("link", { name })).toHaveCount(1);
  });
}
