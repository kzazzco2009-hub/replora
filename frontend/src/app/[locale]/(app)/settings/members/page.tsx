"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, type TableColumn } from "@/components/ui/table";
import { mapProblem } from "@/lib/api/error-messages";
import { useMembers } from "@/lib/api/members";
import { isApiError } from "@/lib/api/problem";
import { useMe } from "@/lib/api/use-me";
import MembersLoading from "./loading";

function memberErrorKey(error: unknown): string {
  return isApiError(error)
    ? mapProblem(error.problem).messageKey
    : "errors.generic";
}

function MembersTable({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations();
  const members = useMembers(workspaceId);
  const columns = [
    { key: "name", header: t("members.name"), rowHeader: true },
    { key: "email", header: t("members.email") },
    { key: "role", header: t("members.role") },
  ] satisfies TableColumn[];
  const rows = (members.data ?? []).map((member) => ({
    id: member.user_id,
    cells: {
      name: <bdi className="wrap-anywhere">{member.display_name}</bdi>,
      email: (
        <bdi dir="ltr" className="wrap-anywhere">
          {member.email}
        </bdi>
      ),
      role: t(`members.roles.${member.role}`),
    },
  }));

  if (members.isError) {
    return (
      <ErrorState
        title={t(memberErrorKey(members.error))}
        action={
          <Button
            variant="secondary"
            onClick={() => void members.refetch()}
            disabled={members.isFetching}
          >
            {t("runReview.retry")}
          </Button>
        }
      />
    );
  }

  return (
    <Table
      caption={t("members.heading")}
      hideCaption
      columns={columns}
      rows={rows}
      loading={
        members.isPending && (
          <Skeleton
            variant="table-rows"
            columns={columns.length}
            aria-label={t("members.loading")}
          />
        )
      }
      emptyState={<EmptyState title={t("members.empty")} />}
    />
  );
}

export default function MembersPage() {
  const t = useTranslations();
  const me = useMe();
  const workspaceId = me.data?.memberships[0]?.id;

  if (me.isPending) return <MembersLoading />;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("members.heading")}</h1>
      {workspaceId ? (
        <MembersTable workspaceId={workspaceId} />
      ) : (
        <EmptyState title={t("members.noWorkspace")} />
      )}
    </div>
  );
}
