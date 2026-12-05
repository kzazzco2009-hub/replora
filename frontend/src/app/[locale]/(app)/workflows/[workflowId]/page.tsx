"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { WorkflowDetail } from "@/components/features/workflows/workflow-detail";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/lib/api/use-me";

export default function WorkflowDetailPage() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const t = useTranslations("workflowDetail");
  const me = useMe();
  const wsId = me.data?.memberships[0]?.id;

  if (wsId) return <WorkflowDetail wsId={wsId} workflowId={workflowId} />;
  if (me.isPending)
    return <Skeleton variant="card" aria-label={t("loading")} />;
  return <ErrorState title={t("requestFailed")} />;
}
