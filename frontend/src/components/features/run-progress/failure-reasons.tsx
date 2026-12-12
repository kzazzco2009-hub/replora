import { CircleX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { IssueMessage } from "@/components/features/run-review/run-plan";
import type { RunIssue } from "@/lib/api/runs";

/** These are also shown under their step. */
const STEP_CODES = new Set(["NODE_FAILED", "NODE_SKIPPED"]);

/** Why a FAILED run failed, once per code. A step's code is a reason only when there is no other. */
export function FailureReasons({ issues }: { issues: RunIssue[] }) {
  const t = useTranslations();
  const id = useId();
  // `failure_issues` also holds the steps' warnings, which are not reasons.
  const reasons = [
    ...new Map(
      issues
        .filter((issue) => t.has(`errors.run.${issue.code}`))
        .map((issue) => [issue.code, issue]),
    ).values(),
  ];
  const runWide = reasons.filter((issue) => !STEP_CODES.has(issue.code));
  const shown = runWide.length ? runWide : reasons.slice(0, 1);
  if (!shown.length) return null;

  return (
    <section
      aria-labelledby={id}
      className="space-y-2 rounded-panel border border-line p-4 wrap-anywhere"
    >
      <h2 id={id} className="flex items-center gap-2 font-semibold">
        <CircleX aria-hidden="true" size={18} className="shrink-0" />
        {t("runProgress.failure.title")}
      </h2>
      {shown.map((issue) => (
        <p key={issue.code}>
          <IssueMessage issue={issue} />
        </p>
      ))}
      {/* The other reasons' copy already says what to do next. */}
      {shown.some((issue) => issue.code === "RUN_TIMEOUT") && (
        <p>{t("runProgress.failure.timeoutNext")}</p>
      )}
    </section>
  );
}
