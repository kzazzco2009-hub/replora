/**
 * The workflow a run was saved as, kept only in this browser: the API does not link a run to the
 * workflows saved from it.
 */
const key = (runId: string) => `replora:saved-run:${runId}`;

export function readSavedRun(runId: string): string | null {
  try {
    return localStorage.getItem(key(runId));
  } catch {
    return null;
  }
}

export function writeSavedRun(runId: string, workflowId: string): void {
  try {
    localStorage.setItem(key(runId), workflowId);
  } catch {
    // Private window or blocked storage: it just won't survive a reload.
  }
}
