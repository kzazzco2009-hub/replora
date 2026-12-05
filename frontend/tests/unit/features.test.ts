import { afterEach, describe, expect, it, vi } from "vitest";
import { isAiPlannerEnabled } from "../../src/lib/features";

afterEach(() => vi.unstubAllEnvs());

describe("isAiPlannerEnabled", () => {
  it('is on when the flag is "true", even in production', () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_AI_PLANNER", "true");
    expect(isAiPlannerEnabled()).toBe(true);
  });

  it('is off when the flag is "false", even outside production', () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_AI_PLANNER", "false");
    expect(isAiPlannerEnabled()).toBe(false);
  });

  it.each([undefined, "", "yes"])(
    "follows NODE_ENV when the flag is %j: on in dev and test, off in production",
    (flag) => {
      vi.stubEnv("NEXT_PUBLIC_AI_PLANNER", flag);
      for (const env of ["development", "test"]) {
        vi.stubEnv("NODE_ENV", env);
        expect(isAiPlannerEnabled()).toBe(true);
      }
      vi.stubEnv("NODE_ENV", "production");
      expect(isAiPlannerEnabled()).toBe(false);
    },
  );
});
