/** The workflow detail page (P13.4 PR 3 fills it in). */
export const workflowPath = (locale: string, id: string) =>
  `/${locale}/workflows/${encodeURIComponent(id)}`;
