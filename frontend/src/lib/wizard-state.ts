/** What the new-run wizard needs to come back after a refresh: ids only, never file contents. */
export interface WizardState {
  fileIds: string[];
  templateId: string | null;
  /** Template input index to file id. */
  assignments: Record<number, string>;
  draftId: string | null;
}

/** One entry per workspace, for this tab only. */
const key = (wsId: string) => `replora.new-run.${wsId}`;

export function readWizardState(wsId: string): WizardState | null {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(key(wsId)) ?? "null",
    ) as WizardState | null;
    return Array.isArray(saved?.fileIds) ? saved : null;
  } catch {
    return null;
  }
}

export function writeWizardState(wsId: string, state: WizardState): void {
  try {
    sessionStorage.setItem(key(wsId), JSON.stringify(state));
  } catch {
    // Storage is blocked: a refresh starts the wizard over.
  }
}

export function clearWizardState(wsId: string): void {
  try {
    sessionStorage.removeItem(key(wsId));
  } catch {
    // Storage is blocked, so nothing was saved.
  }
}
