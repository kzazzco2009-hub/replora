/** What Home lists, shared by the page and the server's first read. */
export const limit = 5;
export const workflowLimit = 3;

export const homeRunsKey = (wsId?: string) => ["runs", wsId, { limit }];
export const homeWorkflowsKey = (wsId?: string) => [
  "workflows",
  wsId,
  { limit: workflowLimit },
];
