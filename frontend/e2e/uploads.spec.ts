import { truncateSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import contract from "../../contracts/openapi.json" with { type: "json" };
import { browserData } from "./support/browser-data";
import { sampleDocx } from "./support/docx";
import { translator, type Locale } from "./support/messages";

/** T10.2: upload edge cases on the new-run screen, EN and AR. */
type Recording = Window & { intentBodies: string[][] };

/** The JSON keys of every `upload-intent` body; Playwright cannot read a streamed fetch body. */
async function recordIntentBodies(page: Page) {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    const seen = ((window as unknown as Recording).intentBodies =
      [] as string[][]);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.url.endsWith("/upload-intent"))
        seen.push(Object.keys(await request.clone().json()).sort());
      return send(request);
    };
  });
  return () =>
    page.evaluate(() => (window as unknown as Recording).intentBodies);
}

/** The types the API can detect; the messages also name types that are not supported yet. */
const supported =
  contract.components.schemas.File.properties.detected_type.anyOf.flatMap(
    (option) => option.enum ?? [],
  );

const orders = path.join(import.meta.dirname, "fixtures", "orders.csv");
const gif = {
  name: "photo.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("GIF89a"),
};
const csv = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    name: `part-${i + 1}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(`order_id,amount\nO-${i},1\n`),
  }));

for (const locale of ["en", "ar"] as const) {
  test.describe(locale, () => {
    const t = translator(locale);

    /** The new-run screen once `GET /limits` is on screen, so the client checks are live. */
    async function open(page: Page) {
      await page.goto(`/${locale}/new-run`);
      await expect(page.getByText(/MB|\bB\b/)).toBeVisible();
      const intents: string[] = [];
      page.on("request", (request) => {
        if (request.url().endsWith("/upload-intent"))
          intents.push(request.url());
      });
      return {
        intents,
        browse: page.getByLabel(t("upload.browse")),
        next: page.getByRole("button", { name: t("newRunWizard.next") }),
        row: (name: string) =>
          page.getByRole("listitem").filter({ hasText: name }),
      };
    }
    const ready = t("upload.ready", { type: "CSV" });

    test("a file whose content is not a supported type is rejected", async ({
      page,
    }) => {
      const { browse, next, row } = await open(page);
      await browse.setInputFiles(gif);
      const types = new Intl.ListFormat(locale, { type: "conjunction" }).format(
        supported.map((type) => t(`fileTypes.${type}`)),
      );
      await expect(row(gif.name)).toContainText(
        t("errors.rejection.FILE_TYPE_UNSUPPORTED", { types }),
      );
      await expect(next).toBeDisabled();
    });

    test("a Word document shows its type name and icon", async ({ page }) => {
      const { browse, row } = await open(page);
      await browse.setInputFiles({
        name: "memo.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: sampleDocx(),
      });
      const memo = row("memo.docx");
      await expect(memo).toContainText(
        t("upload.ready", { type: t("fileTypes.docx") }),
      );
      await expect(memo.locator('[data-file-type="docx"]')).toBeVisible();
    });

    test("one byte over the size limit is blocked before any request", async ({
      page,
    }, info) => {
      const limits = await (await page.request.get("/api/v1/limits")).json();
      const big = info.outputPath("big.csv");
      writeFileSync(big, "");
      truncateSync(big, limits.max_file_size + 1);
      const { browse, next, row, intents } = await open(page);
      await browse.setInputFiles(big);
      await expect(row("big.csv")).toContainText(
        t("errors.problem.FILE_TOO_LARGE"),
      );
      await expect(next).toBeDisabled();
      expect(intents).toEqual([]);
    });

    test("the screen follows the limits the API reports", async ({ page }) => {
      await browserData(page);
      await page.route("**/api/v1/limits", async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          json: { ...(await response.json()), max_file_size: 10 },
        });
      });
      const { browse, row } = await open(page);
      await browse.setInputFiles(orders);
      await expect(row("orders.csv")).toContainText(
        t("errors.problem.FILE_TOO_LARGE"),
      );
    });

    test("an eleventh file blocks the batch until one is removed", async ({
      page,
    }) => {
      const { browse, next, row, intents } = await open(page);
      const blocked = page
        .getByRole("listitem")
        .filter({ hasText: t("upload.tooManyFiles") });
      await browse.setInputFiles(csv(11));
      await expect(blocked).toHaveCount(11);
      await expect(next).toBeDisabled();
      expect(intents).toEqual([]);

      // Back within the limit, the other ten go ahead on their own.
      await page
        .getByRole("button", {
          name: t("upload.remove", { name: "part-11.csv" }),
        })
        .click();
      await expect(row(".csv").filter({ hasText: ready })).toHaveCount(10);
      await expect(blocked).toHaveCount(0);
      await expect(next).toBeEnabled();
    });

    test("the same file twice is listed once, with a note", async ({
      page,
    }) => {
      const bodies = await recordIntentBodies(page);
      const { browse, row } = await open(page);
      await browse.setInputFiles(orders);
      await expect(row("orders.csv")).toContainText(ready);
      await browse.setInputFiles(orders);
      await expect(
        page.getByText(
          t("upload.alreadyAdded", { name: "\u2068orders.csv\u2069" }),
        ),
      ).toBeVisible();
      await expect(row("orders.csv")).toHaveCount(1);
      const keys = ["content_type", "display_name", "size"]; // no sha256
      expect(await bodies()).toEqual([keys]);
    });

    test("a dropped upload offers a retry that succeeds", async ({ page }) => {
      let drops = 1;
      await page.route("**/api/v1/storage/**", async (route) => {
        if (route.request().method() === "PUT" && drops-- > 0)
          await route.abort("connectionreset");
        else await route.continue();
      });
      const { browse, next, row, intents } = await open(page);
      await browse.setInputFiles(orders);
      await expect(row("orders.csv")).toContainText(t("upload.failed"));
      await expect(next).toBeDisabled();
      await row("orders.csv")
        .getByRole("button", { name: t("upload.reupload") })
        .click();
      await expect(row("orders.csv")).toContainText(ready);
      await expect(next).toBeEnabled();
      expect(intents).toHaveLength(2); // a fresh intent for the retry
    });

    test("a full workspace is explained on the file", async ({ page }) => {
      await page.route("**/files/upload-intent", (route) =>
        route.fulfill({
          status: 413,
          contentType: "application/problem+json",
          json: {
            type: "about:blank",
            title: "Quota exceeded",
            status: 413,
            code: "QUOTA_EXCEEDED",
          },
        }),
      );
      const { browse, row } = await open(page);
      await browse.setInputFiles(orders);
      await expect(row("orders.csv")).toContainText(
        t("errors.problem.QUOTA_EXCEEDED"),
      );
    });
  });
}
