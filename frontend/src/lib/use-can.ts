import { useMe, type Me } from "./api/use-me";

type Role = Me["memberships"][number]["role"];

const EVERYONE: Role[] = ["owner", "admin", "member", "viewer"];
const EDITORS: Role[] = ["owner", "admin", "member"];
const MANAGERS: Role[] = ["owner", "admin"];

/** A copy of `MATRIX` in `backend/app/auth/permissions.py`; a test keeps the two equal. */
export const PERMISSIONS = {
  "workspace.read": EVERYONE,
  "workspace.delete": ["owner"],
  "members.manage": MANAGERS,
  "files.read": EVERYONE,
  "files.upload": EDITORS,
  "files.delete": EDITORS,
  "drafts.read": EVERYONE,
  "drafts.create": EDITORS,
  "workflows.read": EVERYONE,
  "workflows.save": EDITORS,
  "runs.read": EVERYONE,
  "runs.create": EDITORS,
  "runs.approve": EDITORS,
  "runs.cancel": EDITORS,
  "audit.read": MANAGERS,
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

/**
 * Whether to offer an action in this workspace (by default the one the pages show, the first).
 * False only once the role is known to lack it: the API enforces the table (S-64), and an
 * editor's buttons do not pop in while `me` loads.
 */
export function useCan(permission: Permission, wsId?: string): boolean {
  const memberships = useMe().data?.memberships;
  const role = (
    wsId ? memberships?.find((m) => m.id === wsId) : memberships?.[0]
  )?.role;
  return !role || (PERMISSIONS[permission] as Role[]).includes(role);
}
