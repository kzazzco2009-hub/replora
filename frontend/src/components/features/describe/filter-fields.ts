import type { Edit } from "./param-values";

type Values = Record<string, Edit>;

const NO_VALUE = ["empty", "not_empty"];
const ORDERED = [
  "greater",
  "greater_or_equal",
  "less",
  "less_or_equal",
  "between",
];

/** `filter_rows`: only the settings its condition uses. */
export function isFilterFieldShown(name: string, { test }: Values) {
  if (name === "value")
    return test !== "one_of" && !NO_VALUE.includes(String(test));
  if (name === "values") return test === "one_of";
  if (name === "upper") return test === "between";
  return true;
}

/**
 * What a chosen condition still needs. An order between texts is refused: it would keep 999 as
 * "greater than 1000", and nothing would say so.
 */
export function filterProblem(name: string, values: Values) {
  if (!values.test) return undefined;
  if (name === "as")
    return ORDERED.includes(String(values.test)) && values.as === "text"
      ? "orderedText"
      : undefined;
  return ["value", "values", "upper"].includes(name) && !values[name]
    ? "required"
    : undefined;
}
