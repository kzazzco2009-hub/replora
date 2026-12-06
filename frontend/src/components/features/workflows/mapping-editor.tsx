"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  useCreateWorkflowVersion,
  workflowError,
  type ColumnMapping,
  type InputDrift,
} from "@/lib/api/workflows";

type Choices = Record<string, Record<string, string>>;

const missingColumns = (item: InputDrift) =>
  item.expected_columns.filter(
    (column) => !item.found_columns.includes(column),
  );

/** Each missing column starts on the backend's suggestion, if it has one. */
function suggested(drift: InputDrift[]): Choices {
  return Object.fromEntries(
    drift.map((item) => [
      item.input,
      Object.fromEntries(
        item.suggestions.map(({ expected, found }) => [expected, found]),
      ),
    ]),
  );
}

/**
 * One row per missing expected column, choosing among the found columns (each only once
 * per input, as the API requires). Saving makes the next version; the caller re-checks.
 */
export function MappingEditor({
  wsId,
  workflowId,
  baseVersion,
  drift,
  onSaved,
  onStale,
}: {
  wsId: string;
  workflowId: string;
  baseVersion: number;
  drift: InputDrift[];
  onSaved: (version: number) => void;
  onStale: () => void;
}) {
  const t = useTranslations("mapping");
  const message = useTranslations();
  const create = useCreateWorkflowVersion(wsId, workflowId);
  const sending = useRef(false);
  const [choices, setChoices] = useState<Choices>(() => suggested(drift));
  const rows = drift.flatMap((item) =>
    missingColumns(item).map((expected) => ({ item, expected })),
  );
  const complete = rows.every(
    ({ item, expected }) => choices[item.input]?.[expected],
  );
  const failure = create.isError ? workflowError(create.error) : undefined;
  const stale =
    create.isError &&
    failure?.messageKey === "errors.problem.BASE_VERSION_STALE";

  function save() {
    if (sending.current) return;
    sending.current = true;
    const mapping: ColumnMapping = {};
    for (const { item, expected } of rows) {
      mapping[item.input] = {
        ...mapping[item.input],
        [expected]: choices[item.input][expected],
      };
    }
    create.mutate(
      { baseVersion, mapping },
      {
        onSuccess: (version) => onSaved(version.version),
        onSettled: () => {
          sending.current = false;
        },
      },
    );
  }

  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">{t("title")}</h3>
      <p className="text-sm">{t("intro")}</p>
      {rows.map(({ item, expected }) => {
        const value = choices[item.input]?.[expected];
        const used = Object.values(choices[item.input] ?? {});
        const field = failure?.fields[`mapping.${item.input}.${expected}`];
        const isSuggested = item.suggestions.some(
          (s) => s.expected === expected && s.found === value,
        );
        return (
          <div
            key={`${item.input}/${expected}`}
            className="flex flex-col gap-1"
          >
            <Select
              label={`${item.input}: ${expected}`}
              placeholder={t("pick")}
              value={value ?? ""}
              options={item.found_columns.map((column) => ({
                value: column,
                label: column,
                disabled: used.includes(column) && column !== value,
              }))}
              error={
                field
                  ? message(
                      field.messageKey,
                      field.params as Record<string, string | number>,
                    )
                  : undefined
              }
              onValueChange={(column) =>
                setChoices((current) => ({
                  ...current,
                  [item.input]: { ...current[item.input], [expected]: column },
                }))
              }
            />
            {isSuggested && <span className="text-sm">{t("suggested")}</span>}
          </div>
        );
      })}
      {failure && <FormAlert title={message(failure.messageKey)} />}
      {stale ? (
        <Button variant="secondary" className="self-start" onClick={onStale}>
          {t("reload")}
        </Button>
      ) : (
        <Button
          className="self-start"
          disabled={!complete || create.isPending}
          aria-busy={create.isPending}
          onClick={save}
        >
          {create.isPending ? t("saving") : t("save")}
        </Button>
      )}
    </section>
  );
}
