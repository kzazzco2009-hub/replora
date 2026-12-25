import { useTranslations } from "next-intl";

/** The words for an operation's settings, the same in the form and in the plan's review. */
export function useParamText() {
  const t = useTranslations("describe.params");
  return {
    /** The same name can mean another thing in one operation (a filter's value is no column). */
    label: (operation: string, name: string) =>
      [`fields.${operation}_${name}`, `fields.${name}`]
        .filter((key) => t.has(key))
        .map((key) => t(key))[0] ?? name,
    option: (value: string) =>
      t.has(`options.${value}`) ? t(`options.${value}`) : value,
  };
}
