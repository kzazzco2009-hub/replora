"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { useRouter } from "@/i18n/routing";
import { useFiles } from "@/lib/api/files";
import { useIdempotencyKey } from "@/lib/api/idempotency";
import {
  useReplayCheck,
  useStartWorkflowRun,
  useWorkflowVersion,
  workflowError,
  type InputDrift,
  type WorkflowDetail,
} from "@/lib/api/workflows";

function Columns({ title, columns }: { title: string; columns: string[] }) {
  return (
    <div>
      <dt className="font-medium">{title}</dt>
      <dd className="flex flex-wrap gap-x-3">
        {columns.map((column) => (
          <bdi key={column} className="whitespace-pre-wrap wrap-anywhere">
            {column}
          </bdi>
        ))}
      </dd>
    </div>
  );
}

export function DriftSummary({ drift }: { drift: InputDrift[] }) {
  const t = useTranslations("runAgain");
  return (
    <div className="flex flex-col gap-3">
      <p role="status">{t("drift")}</p>
      {drift.map((item) => (
        <section key={item.input} className="flex flex-col gap-1">
          <h3 className="font-medium">
            <bdi>{item.input}</bdi>
          </h3>
          <dl className="flex flex-col gap-1 text-sm">
            <Columns title={t("expected")} columns={item.expected_columns} />
            <Columns title={t("found")} columns={item.found_columns} />
          </dl>
          <ul className="m-0 list-none p-0 text-sm">
            {item.suggestions.map((s) => (
              <li key={s.expected}>
                {t.rich("suggestion", {
                  expected: s.expected,
                  found: s.found,
                  b: (chunks) => <bdi>{chunks}</bdi>,
                })}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function RunAgainForm({
  wsId,
  workflow,
}: {
  wsId: string;
  workflow: WorkflowDetail;
}) {
  const t = useTranslations("runAgain");
  const message = useTranslations();
  const router = useRouter();
  const version = useWorkflowVersion(
    wsId,
    workflow.id,
    workflow.latest_version,
  );
  const files = useFiles(wsId);
  const check = useReplayCheck(wsId, workflow.id);
  const start = useStartWorkflowRun(wsId);
  const key = useIdempotencyKey();
  const sending = useRef(false);
  const [chosen, setChosen] = useState<Record<number, string>>({});

  const inputs = version.data?.definition.inputs ?? [];
  const fileIds = inputs.map((_, index) => chosen[index]);
  const complete = inputs.length > 0 && fileIds.every(Boolean);
  const ready = (files.data?.pages ?? [])
    .flatMap((page) => page.items)
    .filter((file) => file.status === "ready");
  const failure = check.isError
    ? workflowError(check.error)
    : start.isError
      ? workflowError(start.error)
      : undefined;
  const expected = failure?.fields.file_ids?.params.expected;

  function choose(index: number, id: string) {
    setChosen((current) => ({ ...current, [index]: id }));
    key.reset();
    check.reset();
    start.reset();
  }

  function startRun() {
    if (sending.current) return;
    sending.current = true;
    start.mutate(
      {
        workflowId: workflow.id,
        version: workflow.latest_version,
        fileIds,
        idempotencyKey: key.value,
      },
      {
        onSuccess: (run) =>
          router.push(`/runs/${encodeURIComponent(run.id)}/review`),
        onSettled: () => {
          sending.current = false;
        },
      },
    );
  }

  if (version.isPending) return <p role="status">{t("loading")}</p>;
  if (version.isError) {
    return (
      <FormAlert title={message(workflowError(version.error).messageKey)} />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {inputs.map((input, index) => (
        <Select
          key={input.name}
          label={input.label || input.name}
          placeholder={t("chooseFile")}
          value={chosen[index] ?? ""}
          options={ready.map((file) => ({
            value: file.id,
            label: file.display_name,
          }))}
          onValueChange={(id) => choose(index, id)}
        />
      ))}
      {files.hasNextPage && (
        <Button
          variant="secondary"
          className="self-start"
          disabled={files.isFetching}
          onClick={() => void files.fetchNextPage()}
        >
          {t("loadMore")}
        </Button>
      )}
      {failure && (
        <FormAlert
          title={
            typeof expected === "number"
              ? t("wrongCount", { expected })
              : message(failure.messageKey)
          }
        />
      )}
      {check.data?.compatible === false && (
        <DriftSummary drift={check.data.drift} />
      )}
      {check.data?.compatible ? (
        <>
          <p role="status">
            {t("compatible")} {t("needsApproval")}
          </p>
          <Button
            className="self-start"
            disabled={start.isPending || start.isSuccess}
            aria-busy={start.isPending}
            onClick={startRun}
          >
            {start.isPending ? t("starting") : t("start")}
          </Button>
        </>
      ) : (
        <Button
          className="self-start"
          disabled={!complete || check.isPending}
          aria-busy={check.isPending}
          onClick={() => check.mutate(fileIds)}
        >
          {check.isPending ? t("checking") : t("check")}
        </Button>
      )}
    </div>
  );
}

/** Replays the latest version on new files: check first, start the run only when compatible. */
export function RunAgain({
  wsId,
  workflow,
}: {
  wsId: string;
  workflow: WorkflowDetail;
}) {
  const t = useTranslations("runAgain");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("action")}</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("description")}
        closeLabel={t("close")}
      >
        <RunAgainForm wsId={wsId} workflow={workflow} />
      </Dialog>
    </>
  );
}
