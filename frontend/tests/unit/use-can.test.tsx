import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS, useCan, type Permission } from "../../src/lib/use-can";

const me = vi.hoisted(() => ({
  memberships: undefined as { id: string; role: string }[] | undefined,
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: me.memberships && { memberships: me.memberships },
  }),
}));

const ROLES = ["owner", "admin", "member", "viewer"];
const source = readFileSync(
  join(import.meta.dirname, "../../../backend/app/auth/permissions.py"),
  "utf8",
);

/** The backend's table, read from its source: `P.NAME: EVERYONE | frozenset({Role.X})`. */
function backendMatrix() {
  const groups: Record<string, string[]> = { EVERYONE: ROLES };
  const roles = (set: string) =>
    [...set.matchAll(/Role\.(\w+)/g)].map(([, name]) => name.toLowerCase());
  for (const [, name, set] of source.matchAll(
    /^(\w+) = frozenset\(\{(.*)\}\)$/gm,
  )) {
    groups[name] = roles(set);
  }
  const names = Object.fromEntries(
    [...source.matchAll(/^ {4}([A-Z_]+) = "([a-z]+\.[a-z]+)"$/gm)].map(
      ([, key, value]) => [key, value],
    ),
  );
  return Object.fromEntries(
    [...source.matchAll(/^ {4}P\.([A-Z_]+): (.+),$/gm)].map(
      ([, key, value]) => [names[key], groups[value] ?? roles(value)],
    ),
  );
}

beforeEach(() => {
  me.memberships = [
    { id: "ws-1", role: "viewer" },
    { id: "ws-2", role: "owner" },
  ];
});

const can = (permission: Permission, wsId?: string) =>
  renderHook(() => useCan(permission, wsId)).result.current;

describe("useCan", () => {
  it("holds the same table as the backend", () => {
    expect(PERMISSIONS).toEqual(backendMatrix());
  });

  it("answers for the named workspace, or the first one", () => {
    expect(can("runs.create", "ws-1")).toBe(false);
    expect(can("runs.create")).toBe(false);
    expect(can("runs.create", "ws-2")).toBe(true);
    expect(can("runs.read", "ws-1")).toBe(true);
  });

  it("keeps members.manage for owners and admins", () => {
    for (const [role, allowed] of [
      ["owner", true],
      ["admin", true],
      ["member", false],
      ["viewer", false],
    ] as const) {
      me.memberships = [{ id: "ws-1", role }];
      expect(can("members.manage", "ws-1")).toBe(allowed);
    }
  });

  it("does not hide anything before the role is known", () => {
    me.memberships = undefined;
    expect(can("runs.create", "ws-1")).toBe(true);
  });
});
