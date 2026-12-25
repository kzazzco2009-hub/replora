"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Input } from "@/components/ui/input";

const EXAMPLES = ["vat", "margin", "late"] as const;
/** Column names and texts, which can be Arabic inside a left-to-right formula. */
const WORDS = /(\[[^\]]*\]|"[^"]*")/;

/** A formula reads left to right in both languages, and so do its examples. */
export function FormulaControl({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("describe.params");
  const id = useId();
  return (
    <div role="group" aria-label={label} aria-describedby={`${id}-hint`}>
      <Input
        label={label}
        dir="ltr"
        spellCheck={false}
        autoCapitalize="none"
        maxLength={500}
        error={error}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div id={`${id}-hint`} className="mt-1.5 text-ink-muted">
        <p>{t("formulaHint")}</p>
        <ul className="list-none space-y-1 p-0">
          {EXAMPLES.map((example) => (
            <li key={example}>
              <code dir="ltr" className="block wrap-anywhere">
                {t(`formulaExamples.${example}`)
                  .split(WORDS)
                  .map((part, index) => (
                    <bdi key={index} dir="ltr">
                      {part}
                    </bdi>
                  ))}
              </code>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
