"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ParamSpec } from "@/components/features/describe/param-values";
import { useParamText } from "@/components/features/describe/use-param-text";
import type { Operation, Run } from "@/lib/api/runs";

type Params = Run["definition"]["nodes"][number]["params"];

/** What the step was told to do, so nobody approves a condition or a formula unseen. */
export function StepSettings({
  operation,
  params,
}: {
  operation: Operation;
  params: Params;
}) {
  const t = useTranslations("runReview");
  const format = useFormatter();
  const { label, option } = useParamText();
  const specs = (operation.params_schema.properties ?? {}) as Record<
    string,
    ParamSpec
  >;
  const entries = Object.entries(params ?? {});
  if (!entries.length) return null;

  function shown(name: string, value: unknown) {
    if (typeof value === "boolean") return t(value ? "yes" : "no");
    if (Array.isArray(value))
      return format.list(
        value.map((item, index) => <bdi key={index}>{String(item)}</bdi>),
        { type: "unit" },
      );
    const text = String(value);
    if (specs[name]?.format === "formula")
      return (
        <code dir="ltr" className="block">
          {text}
        </code>
      );
    return <bdi>{specs[name]?.enum ? option(text) : text}</bdi>;
  }

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h3 className="font-medium">{t("settings")}</h3>
      <dl className="flex flex-col gap-2">
        {entries.map(([name, value]) => (
          <div key={name}>
            <dt className="text-ink-muted">{label(operation.id, name)}</dt>
            <dd className="whitespace-pre-wrap wrap-anywhere">
              {shown(name, value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
