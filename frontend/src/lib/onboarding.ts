/**
 * The first-run card's state, kept only in this browser's localStorage (not per account):
 * no value = default (shown while the workspace has no runs), "1" = dismissed,
 * "pinned" = shown on Home even when there are runs, until dismissed again.
 */
const KEY = "replora:onboarding-dismissed";

export type OnboardingState = "dismissed" | "pinned" | null;

export function readOnboarding(): OnboardingState {
  try {
    const value = localStorage.getItem(KEY);
    return value === "1" ? "dismissed" : value === "pinned" ? "pinned" : null;
  } catch {
    return null;
  }
}

export function writeOnboarding(state: OnboardingState): void {
  try {
    if (state === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, state === "dismissed" ? "1" : "pinned");
  } catch {
    // Private window or blocked storage: the choice just won't survive a reload.
  }
}
