import type { ReadyFile } from "./describe-step";

/** Words in a file's name, English and Arabic, that point to a template's input. */
const HINTS: Record<string, string[]> = {
  "templates.reconcile.inputs.0": ["order", "طلب"],
  "templates.reconcile.inputs.1": ["payment", "دفع"],
};

/** Fills an input when exactly one file's name points to it, and to no other input. */
export function suggestFiles(
  inputs: { title_key: string }[],
  files: ReadyFile[],
): Record<number, string> {
  const matches = inputs.map(({ title_key }) =>
    files.filter(({ displayName }) =>
      (HINTS[title_key] ?? []).some((word) =>
        displayName.toLowerCase().includes(word),
      ),
    ),
  );
  return Object.fromEntries(
    matches.flatMap((found, index) => {
      const taken = matches.some(
        (other, slot) => slot !== index && other.includes(found[0]),
      );
      return found.length === 1 && !taken ? [[index, found[0].id]] : [];
    }),
  );
}
