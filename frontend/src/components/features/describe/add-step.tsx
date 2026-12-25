"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { operationTitleKey } from "@/components/features/run-review/operation-labels";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { Draft } from "@/lib/api/drafts";
import { useFormatters } from "@/lib/use-formatters";
import { addableSteps, tableLinks } from "./plan-steps";

/** Picks a step and its place. The default place is the last one, just before the result. */
export function AddStep({
  definition,
  disabled,
  onAdd,
}: {
  definition: Draft["definition"];
  disabled: boolean;
  onAdd: (operation: string, after: string) => void;
}) {
  const t = useTranslations();
  const { formatNumber } = useFormatters();
  const [operation, setOperation] = useState("");
  const [picked, setPicked] = useState<string>();

  const places = tableLinks(definition)
    .map(({ source }) => {
      const at = definition.nodes.findIndex(({ id }) => id === source.node_id);
      const node = definition.nodes[at];
      const title = operationTitleKey(node.operation.id);
      const file = definition.inputs.find((input) =>
        input.targets.some(({ node_id }) => node_id === node.id),
      )?.label;
      const step = title ? t(title) : node.id;
      return {
        at,
        value: node.id,
        label: t("describe.steps.after", {
          number: formatNumber(at + 1),
          step: file ? `${step} (${file})` : step,
        }),
      };
    })
    .sort((a, b) => a.at - b.at);
  if (!places.length) return null;
  const after = places.find(({ value }) => value === picked) ?? places.at(-1)!;

  return (
    <fieldset className="flex flex-col gap-3 rounded-panel border border-line p-3">
      <legend className="px-1 font-medium">{t("describe.steps.add")}</legend>
      <Select
        label={t("describe.steps.step")}
        placeholder={t("describe.steps.pick")}
        value={operation}
        onValueChange={setOperation}
        options={addableSteps.map((id) => ({
          value: id,
          label: t(`operations.${id}.title`),
        }))}
      />
      <Select
        label={t("describe.steps.place")}
        value={after.value}
        onValueChange={setPicked}
        options={places.map(({ value, label }) => ({ value, label }))}
      />
      <Button
        variant="secondary"
        className="self-start"
        disabled={disabled || !operation}
        onClick={() => {
          onAdd(operation, after.value);
          setOperation("");
          setPicked(undefined);
        }}
      >
        {t("describe.steps.addButton")}
      </Button>
    </fieldset>
  );
}
