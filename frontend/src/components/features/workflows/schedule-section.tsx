"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { DateTime } from "@/components/ui/date-time";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import Link from "next/link";
import {
  useDeleteSchedule,
  workflowError,
  type Schedule,
  type WorkflowDetail,
} from "@/lib/api/workflows";
import { useCan } from "@/lib/use-can";
import { dayName } from "./schedule-days";

function Loading() {
  return <p role="status">{useTranslations("schedule")("loading")}</p>;
}

const ScheduleForm = dynamic(
  () => import("./schedule-form").then((module) => module.ScheduleForm),
  { ssr: false, loading: Loading },
);

/** When this workflow runs by itself, what happened last, and the way to change it. */
export function ScheduleSection({
  wsId,
  workflow,
}: {
  wsId: string;
  workflow: WorkflowDetail;
}) {
  const t = useTranslations("schedule");
  const message = useTranslations();
  const [open, setOpen] = useState(false);
  const remove = useDeleteSchedule(wsId, workflow.id);
  const mayApprove = useCan("runs.approve", wsId);
  const { schedule } = workflow;
  const latest = workflow.versions.find(
    ({ version }) => version === workflow.latest_version,
  );
  const outdated = schedule && schedule.plan_hash !== latest?.plan_hash;

  return (
    <section
      aria-labelledby="schedule-heading"
      className="flex flex-col gap-3 text-sm"
    >
      <h2 id="schedule-heading" className="text-base font-semibold">
        {t("heading")}
      </h2>
      {schedule ? <Saved schedule={schedule} /> : <p>{t("none")}</p>}
      {outdated ? <p role="status">{t("outdated")}</p> : null}
      {remove.isError ? (
        <FormAlert title={message(workflowError(remove.error).messageKey)} />
      ) : null}
      {mayApprove ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {t(schedule ? "change" : "set")}
          </Button>
          {schedule ? (
            <Button
              variant="secondary"
              disabled={remove.isPending}
              aria-busy={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {t("remove")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("description")}
        closeLabel={t("close")}
      >
        <ScheduleForm
          wsId={wsId}
          workflow={workflow}
          onSaved={() => setOpen(false)}
        />
      </Dialog>
    </section>
  );
}

function Saved({ schedule }: { schedule: Schedule }) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const days = new Intl.ListFormat(locale).format(
    schedule.days.map((day) => dayName(locale, day)),
  );
  return (
    <dl className="flex flex-col gap-2">
      <Row label={t("days")}>{days}</Row>
      <Row label={t("files")}>
        {schedule.patterns.map((pattern, index) => (
          <bdi key={index} className="me-3 wrap-anywhere">
            {pattern}
          </bdi>
        ))}
      </Row>
      <Row label={t("next")}>
        {schedule.next_run_at ? (
          <DateTime value={schedule.next_run_at} />
        ) : (
          t("stopped")
        )}
      </Row>
      {schedule.last_at && schedule.last_outcome ? (
        <Row label={t("last")}>
          <DateTime value={schedule.last_at} className="me-2" />
          {t(`outcomes.${schedule.last_outcome}`)}{" "}
          {schedule.last_run_id ? (
            <Link
              href={`/${locale}/runs/${encodeURIComponent(schedule.last_run_id)}`}
              className="inline-flex min-h-11 items-center underline"
            >
              {t("openRun")}
            </Link>
          ) : null}
        </Row>
      ) : null}
    </dl>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="font-medium">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
