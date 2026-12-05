import { readFileSync } from "node:fs";
import path from "node:path";

export type Locale = "en" | "ar";
type Tree = { [key: string]: string | Tree };

/** Looks up a message in `messages/<locale>.json` by dotted key, filling `{name}` params. */
export function translator(locale: Locale) {
  const file = path.join(
    import.meta.dirname,
    "../../messages",
    `${locale}.json`,
  );
  const tree = JSON.parse(readFileSync(file, "utf8")) as Tree;
  return (key: string, params: Record<string, string> = {}): string => {
    const found = key
      .split(".")
      .reduce<string | Tree | undefined>(
        (node, part) => (typeof node === "object" ? node[part] : undefined),
        tree,
      );
    if (typeof found !== "string")
      throw new Error(`no message ${locale}:${key}`);
    return found.replace(/\{(\w+)\}/g, (_, name: string) => params[name]);
  };
}
