import type { Draft } from "@/lib/api/drafts";

type Definition = Draft["definition"];
type Node = Definition["nodes"][number];

const names = (value: unknown) =>
  Array.isArray(value) ? value.map(String) : [];
const unique = (list: string[]) => [...new Set(list)];

/** The columns that reach a step (or one port of it); `undefined` when only a run can tell. */
export function columnsInto(
  definition: Definition,
  nodeId: string,
  port?: string,
): string[] | undefined {
  const own = definition.inputs
    .filter((input) => input.targets.some((to) => to.node_id === nodeId))
    .flatMap((input) => input.columns ?? []);
  const before = definition.edges
    .filter(
      ({ target }) =>
        target.node_id === nodeId && (!port || target.port === port),
    )
    .map(({ source }) => {
      const node = definition.nodes.find(({ id }) => id === source.node_id);
      return node && columnsAfter(definition, node);
    });
  if (before.includes(undefined)) return undefined;
  return unique([...own, ...before.flatMap((columns) => columns!)]);
}

/** What each operation does to the columns (`app/ops` in the backend). */
function columnsAfter(
  definition: Definition,
  node: Node,
): string[] | undefined {
  const params = node.params ?? {};
  const operation = node.operation.id;
  // Its columns come from the cells.
  if (operation === "pivot_table") return undefined;
  if (operation === "group_rows") {
    const period = params.period_column;
    return [
      ...names(params.by).filter((name) => name !== period),
      ...(period ? [`${period} (${params.period ?? "month"})`] : []),
      ...(params.count === false ? [] : ["count"]),
      ...["sum", "average", "min", "max"].flatMap((figure) =>
        names(params[figure]).map((name) => `${name} (${figure})`),
      ),
    ];
  }
  const table = columnsInto(
    definition,
    node.id,
    operation === "lookup_columns" ? "table" : undefined,
  );
  if (!table) return undefined;
  const into = names(params.into);
  const made = params.into ? [String(params.into)] : [];
  switch (operation) {
    case "select_columns": {
      const chosen = names(params.columns);
      if (!chosen.length) return table;
      return params.mode === "drop"
        ? table.filter((name) => !chosen.includes(name))
        : chosen;
    }
    case "split_column":
      return unique(
        table.flatMap((name) =>
          name !== params.column || !into.length
            ? [name]
            : [...(params.keep_original ? [name] : []), ...into],
        ),
      );
    case "merge_columns": {
      const gone = params.keep_originals ? [] : names(params.columns);
      return unique([...table.filter((name) => !gone.includes(name)), ...made]);
    }
    case "compute_column":
      return unique([...table, ...made]);
    case "lookup_columns":
      return unique([...table, ...names(params.columns)]);
    case "map_columns": {
      const target = names(params.target);
      const source = names(params.source);
      return table.map((name) => target[source.indexOf(name)] ?? name);
    }
    default:
      return table;
  }
}
