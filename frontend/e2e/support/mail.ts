import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { apiLogPath } from "./run-dir";

/**
 * The dev mailer prints `--- email to <address>: <subject>` and then the
 * link on the next line of the API's log. `page` is the link's page
 * (`verify-email`, `reset-password` or `invite`), so an earlier mail to the
 * same address is never mistaken for the one being waited on.
 */
export async function emailLink(
  address: string,
  page: "verify-email" | "reset-password" | "invite",
): Promise<string> {
  let link = "";
  await expect
    .poll(
      () => {
        const lines = readFileSync(apiLogPath(), "utf8").split("\n");
        const at = lines.findLastIndex(
          (line, i) =>
            line.includes(`email to ${address}:`) &&
            lines[i + 1]?.includes(`/${page}?`),
        );
        link = at < 0 ? "" : lines[at + 1].trim();
        return link.startsWith("http");
      },
      { message: `no ${page} email to ${address} in the API log` },
    )
    .toBe(true);
  return link;
}
