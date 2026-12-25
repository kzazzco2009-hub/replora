"use client";

import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormulaControl } from "./formula-control";
import { useParamText } from "./use-param-text";
import type { Edit, ParamField } from "./param-values";

/** Radix has no empty option value, so "leave it to the default" needs one. */
const UNSET = "__unset";

interface ParamControlProps {
  field: ParamField;
  value: Edit;
  columns: string[];
  error?: string;
  onChange: (value: Edit) => void;
}

/** One operation parameter, as the control its schema calls for. */
export function ParamControl(props: ParamControlProps) {
  const { field, value, columns, error, onChange } = props;
  const t = useTranslations("describe.params");
  const { name, operation, kind, spec, required } = field;
  const words = useParamText();
  const label = words.label(operation, name);

  if (typeof value === "boolean") {
    return (
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          checked={value}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
    );
  }
  if (Array.isArray(value)) {
    return (
      <ColumnsControl
        label={label}
        columns={field.columns ?? []}
        value={value}
        error={error}
        onChange={onChange}
      />
    );
  }
  if (kind === "enum" || kind === "column") {
    const choices =
      kind === "enum"
        ? spec.enum!
        : [...new Set([...(field.columns ?? columns), value])];
    const options = choices.filter(Boolean).map((choice) => ({
      value: choice,
      label: kind === "enum" ? words.option(choice) : choice,
    }));
    return (
      <Select
        label={label}
        placeholder={t(kind === "enum" ? "default" : "pickColumn")}
        error={error}
        value={value}
        onValueChange={(next) => onChange(next === UNSET ? "" : next)}
        options={
          required || spec.default !== undefined
            ? options
            : [{ value: UNSET, label: t("default") }, ...options]
        }
      />
    );
  }
  if (kind === "formula") {
    return (
      <FormulaControl
        label={label}
        value={value}
        error={error}
        onChange={onChange}
      />
    );
  }
  if (kind === "list") {
    return (
      <ListControl
        label={label}
        value={value}
        error={error}
        onChange={onChange}
      />
    );
  }
  return (
    <Input
      label={label}
      type={kind === "integer" ? "number" : "text"}
      inputMode={spec.pattern ? "decimal" : undefined}
      dir={kind === "integer" || spec.pattern ? "ltr" : "auto"}
      error={error}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function ListControl({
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
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        dir="auto"
        rows={3}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        className={`rounded-control border bg-surface px-3 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${error ? "border-missing" : "border-line"}`}
      />
      <p id={`${id}-hint`} className="flex items-center gap-1 text-ink-muted">
        {error ? (
          <AlertCircle aria-hidden="true" size={16} className="text-missing" />
        ) : null}
        {error ?? t("onePerLine")}
      </p>
    </div>
  );
}

/** A list of column names, picked from the files; a name the files lack stays until unticked. */
function ColumnsControl({
  label,
  columns,
  value,
  error,
  onChange,
}: {
  label: string;
  columns: string[];
  value: string[];
  error?: string;
  onChange: (value: string[]) => void;
}) {
  const t = useTranslations("describe.params");
  const id = useId();
  return (
    <fieldset aria-describedby={`${id}-hint`} className="min-w-0">
      <legend className="text-sm font-medium text-ink">{label}</legend>
      <div className="flex flex-wrap gap-x-4">
        {[...new Set([...columns, ...value])].map((column) => (
          <label
            key={column}
            className="flex min-h-11 min-w-0 items-center gap-2"
          >
            <input
              type="checkbox"
              checked={value.includes(column)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, column]
                    : value.filter((item) => item !== column),
                )
              }
            />
            <bdi className="whitespace-pre-wrap wrap-anywhere">{column}</bdi>
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="flex items-center gap-1 text-ink-muted">
        {error ? (
          <AlertCircle aria-hidden="true" size={16} className="text-missing" />
        ) : null}
        {error ?? t("pickColumns")}
      </p>
    </fieldset>
  );
}
