import type { Draft } from "@/lib/api/drafts";

/** The `params_schema` subset the form renders (docs/api_contract.md §5). */
export interface ParamSpec {
  type?: string;
  enum?: string[];
  /** What the backend uses when the parameter is left out. */
  default?: string | boolean;
  pattern?: string;
  format?: string;
  items?: { type?: string; "x-replora-widget"?: string };
  "x-replora-widget"?: string;
  /** The input port whose columns to pick from, when a step reads two tables. */
  "x-replora-port"?: string;
}

export type ParamKind =
  | "column"
  | "columns"
  | "enum"
  | "boolean"
  | "integer"
  | "list"
  | "formula"
  | "text";

export interface ParamField {
  nodeId: string;
  operation: string;
  name: string;
  spec: ParamSpec;
  kind: ParamKind;
  required: boolean;
  /** What a `columns` picker offers, and a `column` one that names its port; what a formula may name. */
  columns?: string[];
}

/** What a control holds: a boolean, the picked columns, or text. */
export type Edit = string | boolean | string[];

export const fieldId = ({ nodeId, name }: ParamField) => `${nodeId}/${name}`;

/** `undefined` for a shape the form does not render; its value is left as it is. */
export function paramKind(spec: ParamSpec): ParamKind | undefined {
  if (spec.type === "array") {
    if (spec.items?.type !== "string") return undefined;
    return spec.items["x-replora-widget"] === "column" ? "columns" : "list";
  }
  if (spec.type === "boolean" || spec.type === "integer") return spec.type;
  if (spec.type !== "string") return undefined;
  if (spec.enum) return "enum";
  if (spec.format === "formula") return "formula";
  return spec["x-replora-widget"] === "column" ? "column" : "text";
}

export function toEdit(kind: ParamKind, value: unknown): Edit {
  if (kind === "boolean") return value === true;
  if (kind === "columns") return Array.isArray(value) ? value.map(String) : [];
  if (Array.isArray(value)) return value.join("\n");
  return value === undefined || value === null ? "" : String(value);
}

/** `undefined` removes the parameter. A list is one item per line. */
function toValue(kind: ParamKind, edit: Edit) {
  if (typeof edit === "boolean") return edit;
  if (Array.isArray(edit)) return edit.length ? edit : undefined;
  if (kind === "list") {
    const items = edit.split("\n").filter((line) => line !== "");
    return items.length ? items : undefined;
  }
  if (edit === "") return undefined;
  return kind === "integer" ? Number(edit) : edit;
}

/** The columns of the files that feed a step (or one port of it), directly or through others. */
export function feedingColumns(
  { inputs, edges }: Draft["definition"],
  nodeId: string,
  port?: string,
) {
  const upstream = new Set(
    port
      ? edges
          .filter(
            ({ target }) => target.node_id === nodeId && target.port === port,
          )
          .map(({ source }) => source.node_id)
      : [nodeId],
  );
  // A Set also visits what is added while it is walked.
  for (const id of upstream) {
    for (const edge of edges) {
      if (edge.target.node_id === id) upstream.add(edge.source.node_id);
    }
  }
  const feeding = inputs.filter((input) =>
    input.targets.some((target) => upstream.has(target.node_id)),
  );
  return [...new Set(feeding.flatMap((input) => input.columns ?? []))];
}

/** The definition with the edited parameters; untouched ones stay exactly. */
export function applyEdits(
  definition: Draft["definition"],
  fields: ParamField[],
  edits: Record<string, Edit>,
): Draft["definition"] {
  return {
    ...definition,
    nodes: definition.nodes.map((node) => {
      const params = { ...node.params };
      for (const field of fields) {
        const id = fieldId(field);
        if (field.nodeId !== node.id || !(id in edits)) continue;
        const value = toValue(field.kind, edits[id]);
        if (value === undefined) delete params[field.name];
        else params[field.name] = value;
      }
      return { ...node, params };
    }),
  };
}
