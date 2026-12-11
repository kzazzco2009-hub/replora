"use client";

import { Info, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DraftParams } from "./draft-params";
import { Badge } from "@/components/ui/badge";
import type { Draft } from "@/lib/api/drafts";
import { DraftIssues } from "./draft-issues";

const knownFields = new Set([
  "request",
  "file_names",
  "file_types",
  "columns",
  "row_counts",
  "sample_rows",
]);

/**
 * The draft's explanation. AI drafts carry `text` (already in the user's
 * locale, labelled as AI-written); template drafts carry `key` + `params`.
 * Also shows what was sent to the AI and the `AI_FALLBACK` warning, which is
 * read raw because the code is not in the contract's validation codes yet.
 */
export function PlannerExplanation({ draft: created }: { draft: Draft }) {
  const t = useTranslations();
  const [saved, setSaved] = useState<Draft>();
  const draft = saved ?? created;
  const { explanation, ai_disclosure: sent, planner } = draft;
  const fellBack = draft.validation.warnings.some(
    (warning) => warning.code === "AI_FALLBACK",
  );
  const text =
    planner === "ai" || !explanation.key
      ? explanation.text
      : t(
          explanation.key,
          explanation.params as Record<string, string | number> | undefined,
        );
  const fields = [
    ...new Set(
      sent.sent_fields.map((field) =>
        knownFields.has(field) ? field : "other",
      ),
    ),
  ];

  return (
    <div className="flex flex-col gap-3">
      {fellBack ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-panel border border-line bg-surface-raised p-3 text-sm text-ink"
        >
          <Info
            aria-hidden="true"
            size={20}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0"
          />
          <p>{t("describe.ai.fallback")}</p>
        </div>
      ) : null}
      {planner === "ai" ? (
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
          <Badge>
            <Sparkles aria-hidden="true" size={14} strokeWidth={1.75} />
            {t("describe.ai.badge")}
          </Badge>
          {t("describe.ai.writtenByAi")}
        </p>
      ) : null}
      <p className="text-sm text-ink-muted">{text}</p>
      <DraftIssues draft={draft} />
      {fields.length > 0 ? (
        <section className="flex flex-col gap-1 rounded-panel border border-line p-3 text-sm text-ink">
          <h3 className="font-semibold">{t("describe.ai.sentHeading")}</h3>
          <ul className="list-disc ps-5">
            {fields.map((field) => (
              <li key={field}>{t(`describe.ai.fields.${field}`)}</li>
            ))}
          </ul>
          <p>
            {t(
              sent.samples_sent
                ? "describe.ai.samplesSent"
                : "describe.ai.samplesNotSent",
            )}
          </p>
        </section>
      ) : null}
      {draft.definition.nodes.length > 0 ? (
        <DraftParams draftId={draft.id} onSaved={setSaved} />
      ) : null}
    </div>
  );
}
