"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import {
  useSaveSchedule,
  useWorkflowVersion,
  workflowError,
  type WorkflowDetail,
  type WorkflowVersion,
} from "@/lib/api/workflows";
import { PlanSummary } from "./plan-summary";
import { dayName, isoDays, suggestPattern } from "./schedule-days";

interface ScheduleFormProps {
  wsId: string;
  workflow: WorkflowDetail;
  onSaved: () => void;
}

/** Loads the latest version, whose plan the schedule approves. */
export function ScheduleForm(props: ScheduleFormProps) {
  const t = useTranslations("schedule");
  const message = useTranslations();
  const { wsId, workflow } = props;
  const version = useWorkflowVersion(
    wsId,
    workflow.id,
    workflow.latest_version,
  );
  if (version.data) return <Fields {...props} version={version.data} />;
  if (version.isPending) return <p role="status">{t("loading")}</p>;
  return (
    <ErrorState
      title={message(workflowError(version.error).messageKey)}
      action={
        <Button variant="secondary" onClick={() => void version.refetch()}>
          {t("retry")}
        </Button>
      }
    />
  );
}

function Fields({
  wsId,
  workflow,
  version,
  onSaved,
}: ScheduleFormProps & { version: WorkflowVersion }) {
  const t = useTranslations("schedule");
  const message = useTranslations();
  const locale = useLocale();
  const save = useSaveSchedule(wsId, workflow.id);
  const { inputs, nodes } = version.definition;
  const [days, setDays] = useState(workflow.schedule?.days ?? []);
  const [patterns, setPatterns] = useState(
    () =>
      workflow.schedule?.patterns ??
      inputs.map((input) => suggestPattern(input.label)),
  );
  const [approved, setApproved] = useState(false);
  const complete =
    days.length > 0 && patterns.every((pattern) => pattern.trim()) && approved;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!complete || save.isPending) return;
        save.mutate(
          {
            plan_hash: version.plan_hash,
            days,
            patterns: patterns.map((pattern) => pattern.trim()),
          },
          { onSuccess: onSaved },
        );
      }}
    >
      <fieldset aria-describedby="schedule-days-hint" className="min-w-0">
        <legend className="text-sm font-medium">{t("days")}</legend>
        <div className="flex flex-wrap gap-x-4">
          {isoDays.map((day) => (
            <label key={day} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={days.includes(day)}
                onChange={(event) =>
                  setDays(
                    event.target.checked
                      ? [...days, day]
                      : days.filter((other) => other !== day),
                  )
                }
              />
              {dayName(locale, day)}
            </label>
          ))}
        </div>
        <p id="schedule-days-hint" className="text-sm text-ink-muted">
          {t("daysHint")}
        </p>
      </fieldset>
      <fieldset
        aria-describedby="schedule-files-hint"
        className="flex min-w-0 flex-col gap-3"
      >
        <legend className="mb-2 text-sm font-medium">{t("files")}</legend>
        <p id="schedule-files-hint" className="text-sm text-ink-muted">
          {t("filesHint")}
        </p>
        {inputs.map((input, index) => (
          <Input
            key={input.name}
            dir="auto"
            maxLength={100}
            label={t("pattern", { input: input.label ?? input.name })}
            value={patterns[index]}
            onChange={(event) =>
              setPatterns(
                patterns.map((old, at) =>
                  at === index ? event.target.value : old,
                ),
              )
            }
          />
        ))}
      </fieldset>
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">{t("plan")}</h3>
        <PlanSummary nodes={nodes} />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={approved}
            onChange={(event) => setApproved(event.target.checked)}
          />
          {t("approve")}
        </label>
      </section>
      {save.isError ? (
        <FormAlert title={message(workflowError(save.error).messageKey)} />
      ) : null}
      <Button
        type="submit"
        variant="stamp"
        className="self-start"
        disabled={!complete || save.isPending}
        aria-busy={save.isPending}
      >
        {t("save")}
      </Button>
    </form>
  );
}
