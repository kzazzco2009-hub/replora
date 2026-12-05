/**
 * Build-time flag: is the AI planner offered? `NEXT_PUBLIC_AI_PLANNER` is
 * "true" or "false"; unset, it is on everywhere except production builds.
 * Read as a direct `process.env` access so Next.js inlines it at build time.
 */
export function isAiPlannerEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_AI_PLANNER;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}
