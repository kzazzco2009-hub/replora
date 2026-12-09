// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

/** The rules the project's own config reports for `code`, as a file in `src`. */
async function lint(code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath: "src/probe.tsx" });
  return result.messages.map((message) => message.ruleId);
}

const jsx = (element: string) =>
  `export const Probe = ({ html }: { html: string }) => ${element};\n`;

describe("lint bans HTML sinks in src (S-60)", { timeout: 60_000 }, () => {
  it.each([
    [
      "on an element",
      jsx("<div dangerouslySetInnerHTML={{ __html: html }} />"),
    ],
    [
      "on a component",
      `const Box = (props: object) => <div {...props} />;\n${jsx("<Box dangerouslySetInnerHTML={{ __html: html }} />")}`,
    ],
  ])("dangerouslySetInnerHTML %s", async (_where, code) => {
    expect(await lint(code)).toContain("react/no-danger");
  });

  it.each([
    jsx("<div {...{ dangerouslySetInnerHTML: { __html: html } }} />"),
    "export const f = (el: HTMLElement, v: string) => { el.innerHTML = v; };\n",
    "export const f = (el: HTMLElement, v: string) => { el.outerHTML += v; };\n",
    'export const f = (el: HTMLElement, v: string) => el.insertAdjacentHTML("beforeend", v);\n',
    "export const f = (v: string) => document.write(v);\n",
  ])("%s", async (code) => {
    expect(await lint(code)).toContain("no-restricted-syntax");
  });

  it("allows user text rendered as text, and reading innerHTML", async () => {
    expect(await lint(jsx("<div>{html}</div>"))).toEqual([]);
    expect(
      await lint("export const f = (el: HTMLElement) => el.innerHTML;\n"),
    ).toEqual([]);
  });
});
