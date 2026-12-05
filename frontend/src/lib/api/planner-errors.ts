import type { ApiError } from "./problem";

const MESSAGE_KEYS: Record<string, string> = {
  PLANNER_BUDGET_EXCEEDED: "describe.ai.budgetExceeded",
  PLANNER_UNAVAILABLE: "describe.ai.unavailable",
};

/** Retry-After seconds as "5 minutes" / "2 hours", with Western digits in every locale. */
function formatWait(seconds: number, locale: string): string {
  const minutes = Math.ceil(seconds / 60);
  const hours = minutes >= 60;
  return new Intl.NumberFormat(`${locale}-u-nu-latn`, {
    style: "unit",
    unit: hours ? "hour" : "minute",
    unitDisplay: "long",
  }).format(hours ? Math.ceil(minutes / 60) : minutes);
}

export interface PlannerAlert {
  messageKey: string;
  params?: { wait: string };
  correlationId?: string | null;
}

/** The two AI planner codes, read raw (not in `PROBLEM_CODES` until the backend PR lands). `null` otherwise. */
export function plannerAlert(
  error: ApiError,
  locale: string,
): PlannerAlert | null {
  const { code, correlation_id: correlationId } = error.problem;
  const seconds = Number(error.retryAfter);
  if (code === "PLANNER_BUDGET_EXCEEDED" && seconds > 0) {
    return {
      messageKey: "describe.ai.budgetExceededWait",
      params: { wait: formatWait(seconds, locale) },
      correlationId,
    };
  }
  const messageKey = MESSAGE_KEYS[code];
  return messageKey ? { messageKey, correlationId } : null;
}
