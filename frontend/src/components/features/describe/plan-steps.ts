import type { Draft } from "@/lib/api/drafts";

type Definition = Draft["definition"];

/** The steps people can add: each reads one table and gives one table. */
export const addableSteps = [
  "filter_rows",
  "sort_rows",
  "dedupe_rows",
  "clean_text",
  "normalize",
  "select_columns",
  "split_column",
  "merge_columns",
  "compute_column",
  "group_rows",
  "pivot_table",
] as const;

const TABLE = "table";

/** The links that carry a table: a step fits on each. The last one is just before the result. */
export const tableLinks = ({ edges }: Definition) =>
  edges.filter(({ source }) => source.port === TABLE);

const isAddable = (operation: string) =>
  addableSteps.some((step) => step === operation);

/** Only a plain step in a chain can go; a read, a match or an export cannot. */
export function isRemovable({ nodes, edges }: Definition, nodeId: string) {
  const node = nodes.find(({ id }) => id === nodeId);
  return (
    !!node &&
    isAddable(node.operation.id) &&
    edges.filter(({ target }) => target.node_id === nodeId).length === 1 &&
    edges.filter(({ source }) => source.node_id === nodeId).length === 1
  );
}

/** The plan with a new step on the link that leaves `after`, and the new step's id. */
export function insertStep(
  definition: Definition,
  after: string,
  operation: { id: string; version: number },
): { definition: Definition; nodeId: string } {
  const { nodes, edges } = definition;
  let number = 1;
  while (nodes.some(({ id }) => id === `added_${number}`)) number += 1;
  const nodeId = `added_${number}`;
  const at = nodes.findIndex(({ id }) => id === after) + 1;
  const link = tableLinks(definition).find(
    ({ source }) => source.node_id === after,
  )!;
  const port = { node_id: nodeId, port: TABLE };
  return {
    nodeId,
    definition: {
      ...definition,
      nodes: [
        ...nodes.slice(0, at),
        { id: nodeId, operation, params: {} },
        ...nodes.slice(at),
      ],
      edges: edges.flatMap((edge) =>
        edge === link
          ? [
              { source: link.source, target: port },
              { source: port, target: link.target },
            ]
          : [edge],
      ),
    },
  };
}

/** The plan without the step: what came before it now feeds what came after. */
export function removeStep(definition: Definition, nodeId: string): Definition {
  const { nodes, edges } = definition;
  const before = edges.find(({ target }) => target.node_id === nodeId)!;
  return {
    ...definition,
    nodes: nodes.filter(({ id }) => id !== nodeId),
    edges: edges
      .filter((edge) => edge !== before)
      .map((edge) =>
        edge.source.node_id === nodeId
          ? { ...edge, source: before.source }
          : edge,
      ),
  };
}
