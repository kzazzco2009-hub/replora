import { expect, it } from "vitest";
import type { RunEvent } from "../../src/lib/api/run-events";

/**
 * Type test: `tsc` fails if the generated RunEvent union gains, loses or
 * renames a member (the `satisfies` and the exhaustive `never` below).
 */
const knownTypes = {
  state_changed: true,
  node_finished: true,
  warning: true,
} satisfies Record<RunEvent["type"], true>;

function describeEvent(event: RunEvent): string {
  switch (event.type) {
    case "state_changed":
      return event.payload.state;
    case "node_finished":
      return `${event.node_id}:${event.payload.warnings.length}`;
    case "warning":
      return event.payload.issue.code;
    default: {
      const unhandled: never = event;
      return unhandled;
    }
  }
}

it("narrows each run event by its type", () => {
  const base = { seq: 1, created_at: "2026-12-04T10:00:00Z" };
  const issue = { code: "W", path: "p", params: {} };
  expect(Object.keys(knownTypes)).toHaveLength(3);
  expect(
    describeEvent({
      ...base,
      type: "state_changed",
      payload: { state: "RUNNING" },
    }),
  ).toBe("RUNNING");
  expect(
    describeEvent({
      ...base,
      type: "node_finished",
      node_id: "n1",
      payload: { warnings: [issue] },
    }),
  ).toBe("n1:1");
  expect(describeEvent({ ...base, type: "warning", payload: { issue } })).toBe(
    "W",
  );
});
