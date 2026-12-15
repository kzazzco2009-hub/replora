"use client";

import { AlertTriangle, XCircle, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { operationTitleKey } from "@/components/features/run-review/operation-labels";
import type { Draft } from "@/lib/api/drafts";

type Issue = Draft["validation"]["errors"][number];

function IssueSection({
  draft,
  issues,
  title,
  icon: Icon,
  iconClass,
}: {
  draft: Draft;
  issues: Issue[];
  title: string;
  icon: LucideIcon;
  iconClass: string;
}) {
  const t = useTranslations();
  const headingId = useId();
  if (!issues.length) return null;

  function message({ code, node_id }: Issue) {
    const key = [`errors.workflow.${code}`, `errors.planner.${code}`].find(
      (candidate) => t.has(candidate),
    );
    const text = t(key ?? "runReview.genericIssue");
    const node = draft.definition.nodes.find((item) => item.id === node_id);
    const step = node && operationTitleKey(node.operation.id);
    return step
      ? t("describe.issues.atStep", { step: t(step), message: text })
      : text;
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-panel border border-line p-3 text-sm text-ink"
    >
      <h3 id={headingId} className="flex items-center gap-2 font-semibold">
        <Icon
          aria-hidden="true"
          size={20}
          strokeWidth={1.75}
          className={`shrink-0 ${iconClass}`}
        />
        {title}
      </h3>
      <ul className="list-disc ps-5">
        {issues.map((issue, index) => (
          <li key={index} className="wrap-anywhere">
            {message(issue)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What the API says is wrong with a draft (`validation`), naming the step when
 * it says which. `AI_FALLBACK` is left to the explanation's own notice.
 */
export function DraftIssues({ draft }: { draft: Draft }) {
  const t = useTranslations("describe.issues");
  const { errors, warnings } = draft.validation;
  return (
    <>
      <IssueSection
        draft={draft}
        issues={errors}
        title={t("errors")}
        icon={XCircle}
        iconClass="text-missing"
      />
      <IssueSection
        draft={draft}
        issues={warnings.filter((issue) => issue.code !== "AI_FALLBACK")}
        title={t("warnings")}
        icon={AlertTriangle}
        iconClass="text-ink-muted"
      />
    </>
  );
}
