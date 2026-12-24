import { readFile } from "node:fs/promises";
import { join } from "node:path";
import tailwind from "@tailwindcss/postcss";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import postcss, { type Root } from "postcss";
import { beforeAll, describe, expect, it } from "vitest";
import { Dialog } from "../../src/components/ui/dialog";
import { Input } from "../../src/components/ui/input";
import { Select } from "../../src/components/ui/select";

let css: Root;

beforeAll(async () => {
  const base = join(import.meta.dirname, "../../src");
  const from = join(base, "app/globals.css");
  const result = await postcss([
    tailwind({ base, optimize: { minify: false } }),
  ]).process(await readFile(from, "utf8"), { from });
  css = result.root;
});

/**
 * The outline an element paints while it is keyboard-focused, from the
 * compiled stylesheet: single-class rules and their `:focus-visible` form,
 * the focus rules winning on specificity. Tailwind v4 writes `outline-2` as
 * `outline-style: var(--tw-outline-style)`, and `outline-none` sets that
 * variable to `none`, so a ring needs an explicit `outline-solid` too.
 */
function focusedOutline(element: HTMLElement) {
  const base: [string, string][] = [];
  const focus: [string, string][] = [];
  const vars = new Map<string, string>();
  css.walkAtRules("property", (rule) => {
    const initial = rule.nodes?.find(
      (node) => node.type === "decl" && node.prop === "initial-value",
    );
    if (initial?.type === "decl") vars.set(rule.params, initial.value);
  });
  css.walkRules((rule) => {
    for (const selector of rule.selectors) {
      const focused = selector.endsWith(":focus-visible");
      const name = selector
        .replace(/:focus-visible$/, "")
        .replace(/^\./, "")
        .replace(/\\(.)/g, "$1");
      if (!element.classList.contains(name)) continue;
      rule.walkDecls((declaration) => {
        (focused ? focus : base).push([declaration.prop, declaration.value]);
      });
    }
  });
  const props = new Map<string, string>();
  for (const [prop, value] of [...base, ...focus]) {
    if (prop.startsWith("--")) vars.set(prop, value);
    else props.set(prop, value);
  }
  const resolve = (value = "") =>
    value.replace(/var\((--[\w-]+)\)/g, (_, name) => vars.get(name) ?? "");
  return {
    style: resolve(props.get("outline-style")),
    width: resolve(props.get("outline-width")),
  };
}

describe.each(["ltr", "rtl"] as const)("focus ring (dir=%s)", (dir) => {
  it("shows a ring on the Select trigger", () => {
    render(
      <NextIntlClientProvider locale={dir === "rtl" ? "ar" : "en"}>
        <div dir={dir}>
          <Select
            label="Orders"
            options={[{ value: "a", label: "A" }]}
            placeholder="Choose"
          />
        </div>
      </NextIntlClientProvider>,
    );
    expect(
      focusedOutline(screen.getByRole("combobox", { name: "Orders" })),
    ).toEqual({ style: "solid", width: "2px" });
  });

  it("shows a ring on the Input", () => {
    render(
      <div dir={dir}>
        <Input label="Name" />
      </div>,
    );
    expect(
      focusedOutline(screen.getByRole("textbox", { name: "Name" })),
    ).toEqual({ style: "solid", width: "2px" });
  });

  it("shows a ring on the Dialog close button", () => {
    render(
      <div dir={dir}>
        <Dialog open onOpenChange={() => {}} title="T" closeLabel="Close">
          <p>Body</p>
        </Dialog>
      </div>,
    );
    expect(
      focusedOutline(screen.getByRole("button", { name: "Close" })),
    ).toEqual({ style: "solid", width: "2px" });
  });
});
