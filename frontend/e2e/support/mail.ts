import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { apiLogPath } from "./run-dir";

/**
 * The dev mailer prints `--- email to <address>: <subject>` and then the
 * link (verify, reset or invite) on the next line of the API's log.
 */
export async function emailLink(address: string): Promise<string> {
  let link = "";
  await expect
    .poll(
      () => {
        const lines = readFileSync(apiLogPath(), "utf8").split("\n");
        const at = lines.findLastIndex((line) =>
          line.includes(`email to ${address}:`),
        );
        link = at < 0 ? "" : lines[at + 1].trim();
        return link.startsWith("http");
      },
      { message: `no email to ${address} in the API log` },
    )
    .toBe(true);
  return link;
}
