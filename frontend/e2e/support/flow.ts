import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Browser, type Page } from "@playwright/test";
import { translator, type Locale } from "./messages";
import { authStatePath, runDir } from "./run-dir";

const fixture = (name: string) =>
  path.join(import.meta.dirname, "..", "fixtures", name);
const files = ["orders.csv", "payments.csv"];

/** The golden flow, one step per function, so a spec can stop at any screen. */
export function steps(page: Page, locale: Locale) {
  const t = translator(locale);
  return {
    open: async () => {
      await page.goto(`/${locale}/new-run`);
      await expect(page.getByLabel(t("upload.browse"))).toBeAttached();
    },
    upload: async () => {
      await page
        .getByLabel(t("upload.browse"))
        .setInputFiles(files.map(fixture));
      for (const name of files) {
        await expect(
          page.getByRole("listitem").filter({ hasText: name }),
        ).toContainText(t("upload.ready", { type: "CSV" }));
      }
    },
    describe: async () => {
      await page.getByRole("button", { name: t("newRunWizard.next") }).click();
      const template = t("templates.reconcile.title");
      await page.getByText(template, { exact: true }).click();
      await expect(page.getByRole("radio", { name: template })).toBeChecked();
      for (const [index, name] of files.entries()) {
        await page
          .getByRole("combobox", {
            name: t(`templates.reconcile.inputs.${index}`),
          })
          .click();
        await page.getByRole("option", { name }).click();
      }
    },
    draft: async () => {
      await page
        .getByRole("button", { name: t("describe.createDraft") })
        .click();
      await expect(
        page.getByRole("heading", { name: t("describe.draftCreatedHeading") }),
      ).toBeVisible();
    },
    /** Saves the created draft as a workflow, closes the dialog and returns the workflow's id. */
    saveWorkflow: async (name: string) => {
      await page
        .getByRole("button", { name: t("saveWorkflow.action") })
        .click();
      const dialog = page.getByRole("dialog", {
        name: t("saveWorkflow.title"),
      });
      await dialog.getByLabel(t("saveWorkflow.name")).fill(name);
      await dialog
        .getByRole("button", { name: t("saveWorkflow.save"), exact: true })
        .click();
      const href = await dialog
        .getByRole("link", { name: t("saveWorkflow.openWorkflow") })
        .getAttribute("href");
      await dialog
        .getByRole("button", { name: t("saveWorkflow.close") })
        .click();
      return href!.split("/").pop()!;
    },
    review: async () => {
      await page.getByRole("button", { name: t("describe.review") }).click();
      await expect(
        page.getByRole("heading", { name: t("runReview.heading") }),
      ).toBeVisible();
    },
    approve: async () => {
      await page.getByRole("button", { name: t("runReview.approve") }).click();
      await page
        .getByRole("dialog", { name: t("runReview.confirmTitle") })
        .getByRole("button", { name: t("runReview.approve") })
        .click();
      await page.getByRole("link", { name: t("runReview.openRun") }).click();
      await expect(
        page.getByText(t("runProgress.outcome.succeeded")),
      ).toBeVisible({ timeout: 60_000 });
    },
    results: async () => {
      await page
        .getByRole("link", { name: t("runProgress.viewResults") })
        .click();
      await expect(
        page.getByRole("heading", { name: t("results.heading") }),
      ).toBeVisible();
    },
  };
}

export interface Seed {
  /** A run waiting for approval. */
  review: string;
  /** A finished run with results. */
  finished: string;
  /** A saved workflow. */
  workflow: string;
}

const runId = (page: Page) => /\/runs\/([^/?#]+)/.exec(page.url())?.[1] ?? "";

/** Creates a saved workflow, one run left at the approval step and one finished run (English, the shared user). */
export async function seed(page: Page): Promise<Seed> {
  const go = steps(page, "en");
  await go.open();
  await go.upload();
  await go.describe();
  await go.draft();
  const workflow = await go.saveWorkflow("Orders and payments");
  await go.review();
  const review = runId(page);

  await go.open();
  await go.upload();
  await go.describe();
  await go.draft();
  await go.review();
  await go.approve();
  return { review, finished: runId(page), workflow };
}

/** One seed per `pnpm test:e2e` run, shared by the spec files (one worker, one DB). */
export async function sharedSeed(browser: Browser): Promise<Seed> {
  const file = path.join(runDir(), "seed.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Seed;
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    storageState: authStatePath(),
  });
  const data = await seed(await context.newPage());
  await context.close();
  writeFileSync(file, JSON.stringify(data));
  return data;
}
