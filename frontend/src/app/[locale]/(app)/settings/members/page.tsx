"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, type TableColumn } from "@/components/ui/table";
import {
  GENERIC_ERROR_MESSAGE_KEY,
  mapProblem,
} from "@/lib/api/error-messages";
import {
  type Member,
  type UpdateMemberRequest,
  useMembers,
  useUpdateMemberRole,
} from "@/lib/api/members";
import { isApiError } from "@/lib/api/problem";
import { useMe } from "@/lib/api/use-me";
import MembersLoading from "./loading";

type ManageRole = UpdateMemberRequest["role"];

const MANAGE_ROLES: ManageRole[] = ["admin", "member", "viewer"];
const NEUTRAL_PROBLEM_STATUSES = new Set([403, 404, 409, 422]);

/**
 * TODO(#170): PERMISSION_DENIED will join the shared PROBLEM_CODES map in
 * that PR. Drop this special case and call mapProblem directly once it's
 * on main.
 */
function memberErrorKey(error: unknown): string {
  if (!isApiError(error)) return "errors.generic";
  if (error.problem.code === "PERMISSION_DENIED")
    return "members.permissionDenied";
  const { messageKey } = mapProblem(error.problem);
  return messageKey === GENERIC_ERROR_MESSAGE_KEY &&
    NEUTRAL_PROBLEM_STATUSES.has(error.problem.status)
    ? "members.actionError"
    : messageKey;
}

function MembersTable({
  workspaceId,
  canManage,
  selfId,
}: {
  workspaceId: string;
  canManage: boolean;
  selfId: string | undefined;
}) {
  const t = useTranslations();
  const members = useMembers(workspaceId);
  const updateRole = useUpdateMemberRole(workspaceId);
  const [notice, setNotice] = useState<string>();

  function manageable(member: Member): boolean {
    return canManage && member.role !== "owner" && member.user_id !== selfId;
  }

  const columns = [
    { key: "name", header: t("members.name"), rowHeader: true },
    { key: "email", header: t("members.email") },
    { key: "role", header: t("members.role") },
  ] satisfies TableColumn[];

  const rows = (members.data ?? []).map((member) => {
    const manage = manageable(member);
    return {
      id: member.user_id,
      cells: {
        name: <bdi className="wrap-anywhere">{member.display_name}</bdi>,
        email: (
          <bdi dir="ltr" className="wrap-anywhere">
            {member.email}
          </bdi>
        ),
        role: manage ? (
          <Select
            label={t("members.changeRole")}
            value={member.role}
            disabled={
              updateRole.isPending &&
              updateRole.variables?.userId === member.user_id
            }
            options={MANAGE_ROLES.map((role) => ({
              value: role,
              label: t(`members.roles.${role}`),
            }))}
            onValueChange={(role) => {
              setNotice(undefined);
              updateRole.mutate(
                { userId: member.user_id, role: role as ManageRole },
                { onSuccess: () => setNotice(t("members.roleUpdated")) },
              );
            }}
          />
        ) : (
          t(`members.roles.${member.role}`)
        ),
      },
    };
  });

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
    <div className="flex flex-col gap-3">
      {updateRole.isError && (
        <FormAlert title={t(memberErrorKey(updateRole.error))} />
      )}
      <p role="status">{notice}</p>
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
    </div>
  );
}

export default function MembersPage() {
  const t = useTranslations();
  const me = useMe();
  const membership = me.data?.memberships[0];
  const workspaceId = membership?.id;
  const canManage =
    membership?.role === "owner" || membership?.role === "admin";

  if (me.isPending) return <MembersLoading />;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("members.heading")}</h1>
      {!canManage && (
        <p className="text-sm text-ink-muted">{t("members.manageNote")}</p>
      )}
      {workspaceId ? (
        <MembersTable
          workspaceId={workspaceId}
          canManage={canManage}
          selfId={me.data?.id}
        />
      ) : (
        <EmptyState title={t("members.noWorkspace")} />
      )}
    </div>
  );
}
