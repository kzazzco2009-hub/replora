export const workflowsPath = (locale: string) => `/${locale}/workflows`;

/** The workflow detail page. */
export const workflowPath = (locale: string, id: string) =>
  `${workflowsPath(locale)}/${encodeURIComponent(id)}`;
