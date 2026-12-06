"use client";

import { useTranslations } from "next-intl";
import {
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import {
  Table,
  type TableColumn,
  type TableRowData,
} from "@/components/ui/table";
import {
  GENERIC_ERROR_MESSAGE_KEY,
  mapProblem,
} from "@/lib/api/error-messages";
import { mapFieldErrors } from "@/lib/api/field-errors";
import {
  type Invitation,
  type InvitationRequest,
  useCreateInvitation,
  useInvitations,
  useRevokeInvitation,
} from "@/lib/api/invitations";
import {
  type Member,
  type UpdateMemberRequest,
  useMembers,
  useRemoveMember,
  useUpdateMemberRole,
} from "@/lib/api/members";
import { isApiError } from "@/lib/api/problem";
import { useMe } from "@/lib/api/use-me";
import MembersLoading from "./loading";
import { useFormatters } from "@/lib/use-formatters";
import { useMounted } from "@/lib/use-mounted";

type ManageRole = UpdateMemberRequest["role"];
type InviteRole = InvitationRequest["role"];
type ColumnKey = "name" | "email" | "role" | "actions";
type InvitationColumnKey = "email" | "role" | "status" | "expires" | "actions";

const MANAGE_ROLES: ManageRole[] = ["admin", "member", "viewer"];
const INVITE_ROLES: InviteRole[] = ["member", "admin", "viewer"];
const NEUTRAL_PROBLEM_STATUSES = new Set([403, 404, 409, 422]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

/** Same TODO(#170) as memberErrorKey above. */
function invitationErrorKey(error: unknown): string {
  if (!isApiError(error)) return "errors.generic";
  if (error.problem.code === "PERMISSION_DENIED")
    return "invitations.permissionDenied";
  const { messageKey } = mapProblem(error.problem);
  return messageKey === GENERIC_ERROR_MESSAGE_KEY &&
    NEUTRAL_PROBLEM_STATUSES.has(error.problem.status)
    ? "invitations.actionError"
    : messageKey;
}

interface ActionMessage {
  key: string;
  params?: Record<string, unknown>;
}

/**
 * Error message for the invite mutation: Retry-After seconds (when the
 * client exposed one) on a 429, per-field messages for a 422 with no
 * form-level entry, else the same mapping as the list (invitationErrorKey).
 */
function invitationActionMessage(error: unknown): ActionMessage | null {
  if (!isApiError(error)) return { key: "errors.generic" };
  if (error.problem.code === "RATE_LIMITED") {
    const seconds = Number(error.retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return { key: "invitations.rateLimitedSeconds", params: { seconds } };
    }
  }
  if (error.problem.code === "VALIDATION_FAILED") {
    const [formError] = mapFieldErrors(error.problem).form;
    return formError
      ? { key: formError.messageKey, params: formError.params }
      : null;
  }
  return { key: invitationErrorKey(error) };
}

function focusFirstInvalid(
  formRef: RefObject<HTMLFormElement | null>,
  alertRef: RefObject<HTMLDivElement | null>,
): void {
  requestAnimationFrame(() => {
    const invalid = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    (invalid ?? alertRef.current)?.focus();
  });
}

function MembersTable({
  workspaceId,
  canManage,
  selfId,
  selfRole,
}: {
  workspaceId: string;
  canManage: boolean;
  selfId: string | undefined;
  selfRole: Member["role"] | undefined;
}) {
  const t = useTranslations();
  const members = useMembers(workspaceId);
  const updateRole = useUpdateMemberRole(workspaceId);
  const removeMember = useRemoveMember(workspaceId);
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [notice, setNotice] = useState<string>();

  /**
   * The backend answers 403 PERMISSION_DENIED when an admin acts on another
   * admin or on the owner, so those controls are hidden here rather than
   * shown and left to fail.
   */
  function manageable(member: Member): boolean {
    if (!canManage || member.role === "owner" || member.user_id === selfId) {
      return false;
    }
    return !(selfRole === "admin" && member.role === "admin");
  }

  /** Role-change errors show on the page; removal errors show in the dialog. */
  const roleError = updateRole.isError
    ? memberErrorKey(updateRole.error)
    : undefined;

  function openRemoveDialog(member: Member) {
    setNotice(undefined);
    removeMember.reset();
    setRemoveTarget(member);
  }

  function closeRemoveDialog() {
    removeMember.reset();
    setRemoveTarget(null);
  }

  const columns: TableColumn<ColumnKey>[] = [
    { key: "name", header: t("members.name"), rowHeader: true },
    { key: "email", header: t("members.email") },
    { key: "role", header: t("members.role") },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: t("members.actions"),
      align: "end",
    });
  }

  const rows: TableRowData<ColumnKey>[] = (members.data ?? []).map((member) => {
    const manage = manageable(member);
    const cells: Record<ColumnKey, ReactNode> = {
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
      actions:
        canManage && manage ? (
          <Button
            variant="secondary"
            className="border-missing text-missing"
            onClick={() => openRemoveDialog(member)}
          >
            {t("members.remove")}
          </Button>
        ) : null,
    };
    return { id: member.user_id, cells };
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
      {roleError && <FormAlert title={t(roleError)} />}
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
      <Dialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeRemoveDialog();
        }}
        title={t("members.removeTitle")}
        closeLabel={t("members.close")}
      >
        {removeTarget && (
          <>
            <p>{t("members.removeBody")}</p>
            <p className="font-medium">
              <bdi className="wrap-anywhere">{removeTarget.display_name}</bdi>{" "}
              <bdi dir="ltr" className="wrap-anywhere">
                ({removeTarget.email})
              </bdi>
            </p>
            {removeMember.isError && (
              <FormAlert title={t(memberErrorKey(removeMember.error))} />
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeRemoveDialog}>
                {t("members.cancel")}
              </Button>
              <Button
                variant="secondary"
                className="border-missing text-missing"
                disabled={removeMember.isPending}
                onClick={() => {
                  const userId = removeTarget.user_id;
                  removeMember.mutate(userId, {
                    onSuccess: () => {
                      closeRemoveDialog();
                      setNotice(t("members.removed"));
                    },
                  });
                }}
              >
                {t("members.removeConfirm")}
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}

function InvitationsSection({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations();
  const invitations = useInvitations(workspaceId);
  const invite = useCreateInvitation(workspaceId);
  const revoke = useRevokeInvitation(workspaceId);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("member");
  const [emailError, setEmailError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [cancelTarget, setCancelTarget] = useState<Invitation | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cancelTriggerRef = useRef<HTMLButtonElement | null>(null);

  const { formatDateTime } = useFormatters();

  const inviteApiError = isApiError(invite.error) ? invite.error : null;
  const inviteFieldErrors =
    inviteApiError?.problem.code === "VALIDATION_FAILED"
      ? mapFieldErrors(inviteApiError.problem)
      : null;
  const serverEmailError = inviteFieldErrors?.fields.email;
  const emailMessage =
    emailError ??
    (serverEmailError
      ? t(
          serverEmailError.messageKey,
          serverEmailError.params as Record<string, string | number>,
        )
      : undefined);

  const actionAlert = invite.isError
    ? invitationActionMessage(invite.error)
    : null;

  function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError(t("errors.validation.MISSING"));
      focusFirstInvalid(formRef, alertRef);
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setEmailError(t("errors.validation.INVALID_EMAIL"));
      focusFirstInvalid(formRef, alertRef);
      return;
    }
    setEmailError(undefined);
    setNotice(undefined);
    invite.mutate(
      { email: trimmed, role },
      {
        onSuccess: () => {
          setEmail("");
          setRole("member");
          setNotice(t("invitations.inviteSuccess"));
        },
        onError: () => focusFirstInvalid(formRef, alertRef),
      },
    );
  }

  const revokeAlert = revoke.isError
    ? invitationActionMessage(revoke.error)
    : null;

  function handleCancelInvitation() {
    if (!cancelTarget) return;
    revoke.mutate(cancelTarget.id, {
      onSuccess: () => {
        setCancelTarget(null);
        setNotice(t("invitations.cancelled"));
        requestAnimationFrame(() => headingRef.current?.focus());
      },
    });
  }

  /** Radix restores focus to the trigger only when it's a Dialog.Trigger;
   * this dialog opens from a plain row button, so it's tracked here instead. */
  function closeCancelDialog() {
    setCancelTarget(null);
    revoke.reset();
    requestAnimationFrame(() => cancelTriggerRef.current?.focus());
  }

  const columns: TableColumn<InvitationColumnKey>[] = [
    { key: "email", header: t("invitations.email"), rowHeader: true },
    { key: "role", header: t("invitations.role") },
    { key: "status", header: t("invitations.status") },
    { key: "expires", header: t("invitations.expires"), align: "end" },
    { key: "actions", header: t("invitations.actions"), align: "end" },
  ];

  const rows: TableRowData<InvitationColumnKey>[] = (
    invitations.data ?? []
  ).map((invitation) => ({
    id: invitation.id,
    cells: {
      email: (
        <bdi dir="ltr" className="wrap-anywhere">
          {invitation.email}
        </bdi>
      ),
      role: t(`members.roles.${invitation.role}`),
      status: (
        <StatusChip
          status={invitation.status}
          label={t(`invitations.statuses.${invitation.status}`)}
        />
      ),
      expires: (
        <bdi dir="ltr">
          <time dateTime={invitation.expires_at}>
            {formatDateTime(invitation.expires_at)}
          </time>
        </bdi>
      ),
      actions:
        invitation.status === "pending" ? (
          <Button
            variant="secondary"
            className="border-missing text-missing"
            aria-label={t("invitations.cancelFor", {
              email: invitation.email,
            })}
            onClick={(event) => {
              setNotice(undefined);
              revoke.reset();
              cancelTriggerRef.current = event.currentTarget;
              setCancelTarget(invitation);
            }}
          >
            {t("invitations.cancel")}
          </Button>
        ) : null,
    },
  }));

  return (
    <div className="flex flex-col gap-4">
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
        {t("invitations.heading")}
      </h2>
      {invitations.isError ? (
        <ErrorState
          title={t(invitationErrorKey(invitations.error))}
          action={
            <Button
              variant="secondary"
              onClick={() => void invitations.refetch()}
              disabled={invitations.isFetching}
            >
              {t("runReview.retry")}
            </Button>
          }
        />
      ) : (
        <Table
          caption={t("invitations.heading")}
          hideCaption
          columns={columns}
          rows={rows}
          loading={
            invitations.isPending && (
              <Skeleton
                variant="table-rows"
                columns={columns.length}
                aria-label={t("invitations.loading")}
              />
            )
          }
          emptyState={<EmptyState title={t("invitations.empty")} />}
        />
      )}
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={handleInviteSubmit}
      >
        {actionAlert ? (
          <div ref={alertRef} tabIndex={-1} className="w-full">
            <FormAlert
              title={t(
                actionAlert.key,
                actionAlert.params as
                  Record<string, string | number> | undefined,
              )}
            />
          </div>
        ) : null}
        <div className="flex-1">
          <Input
            label={t("invitations.inviteEmailLabel")}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError(undefined);
            }}
            error={emailMessage}
          />
        </div>
        <Select
          label={t("invitations.inviteRoleLabel")}
          value={role}
          onValueChange={(value) => setRole(value as InviteRole)}
          options={INVITE_ROLES.map((inviteRole) => ({
            value: inviteRole,
            label: t(`members.roles.${inviteRole}`),
          }))}
        />
        <Button
          type="submit"
          aria-busy={invite.isPending}
          disabled={invite.isPending}
        >
          {invite.isPending
            ? t("invitations.inviteSubmitPending")
            : t("invitations.inviteSubmit")}
        </Button>
      </form>
      <p role="status">{notice}</p>
      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeCancelDialog();
        }}
        title={t("invitations.cancelTitle")}
        closeLabel={t("members.close")}
      >
        {cancelTarget && (
          <>
            <p>{t("invitations.cancelBody")}</p>
            <p className="font-medium">
              <bdi dir="ltr" className="wrap-anywhere">
                {cancelTarget.email}
              </bdi>
            </p>
            {revokeAlert ? (
              <FormAlert
                title={t(
                  revokeAlert.key,
                  revokeAlert.params as
                    Record<string, string | number> | undefined,
                )}
              />
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeCancelDialog}>
                {t("invitations.keepInvitation")}
              </Button>
              <Button
                variant="secondary"
                className="border-missing text-missing"
                aria-busy={revoke.isPending}
                disabled={revoke.isPending}
                onClick={handleCancelInvitation}
              >
                {revoke.isPending
                  ? t("invitations.cancelPending")
                  : t("invitations.cancelConfirm")}
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}

export default function MembersPage() {
  const t = useTranslations();
  const me = useMe();
  const mounted = useMounted();
  const membership = me.data?.memberships[0];
  const workspaceId = membership?.id;
  const canManage =
    membership?.role === "owner" || membership?.role === "admin";

  // The server never has `me`; the cache can already hold it when this hydrates.
  if (!mounted || me.isPending) return <MembersLoading />;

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
          selfRole={membership?.role}
        />
      ) : (
        <EmptyState title={t("members.noWorkspace")} />
      )}
      {workspaceId && canManage && (
        <InvitationsSection workspaceId={workspaceId} />
      )}
    </div>
  );
}
