"use client";

import { useTranslations } from "next-intl";
import { operationTitleKey } from "@/components/features/run-review/operation-labels";
import { StepSettings } from "@/components/features/run-review/step-settings";
import { useOperations } from "@/lib/api/runs";
import type { WorkflowVersion } from "@/lib/api/workflows";

/** Every step of the plan with its settings, so nobody approves it unseen. */
export function PlanSummary({
  nodes,
}: {
  nodes: WorkflowVersion["definition"]["nodes"];
}) {
  const t = useTranslations();
  const operations = useOperations();
  return (
    <ol
      aria-label={t("schedule.plan")}
      className="m-0 flex list-decimal flex-col gap-3 ps-6 text-sm"
    >
      {nodes.map((node) => {
        const title = operationTitleKey(node.operation.id);
        const operation = operations.data?.find(
          ({ id }) => id === node.operation.id,
        );
        return (
          <li key={node.id}>
            <span className="font-medium">{title ? t(title) : node.id}</span>
            {operation ? (
              <StepSettings operation={operation} params={node.params} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
