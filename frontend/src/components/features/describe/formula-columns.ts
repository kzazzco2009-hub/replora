const TEXTS = /"(?:[^"]|"")*"/g;
const COLUMNS = /\[((?:[^[\]]|\[\[|\]\])+)\](?!\])/g;

/** The first `[column]` of a formula that the file doesn't have. Doubled brackets are literal. */
export function unknownColumn(formula: string, columns: string[]) {
  const found = formula.replace(TEXTS, "").matchAll(COLUMNS);
  return [...found]
    .map(([, name]) => name.replaceAll("[[", "[").replaceAll("]]", "]"))
    .find((name) => !columns.includes(name));
}
