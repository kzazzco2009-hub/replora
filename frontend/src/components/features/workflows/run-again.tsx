"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import type { WorkflowDetail } from "@/lib/api/workflows";

function Loading() {
  return <p role="status">{useTranslations("runAgain")("loading")}</p>;
}

const RunAgainForm = dynamic(
  () => import("./run-again-form").then((module) => module.RunAgainForm),
  { ssr: false, loading: Loading },
);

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
