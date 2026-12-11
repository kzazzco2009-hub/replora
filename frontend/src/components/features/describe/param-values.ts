import type { Draft } from "@/lib/api/drafts";

/** The `params_schema` subset the form renders (docs/api_contract.md §5). */
export interface ParamSpec {
  type?: string;
  enum?: string[];
  pattern?: string;
  items?: { type?: string };
  "x-replora-widget"?: string;
}

export type ParamKind =
  "column" | "enum" | "boolean" | "integer" | "list" | "text";

export interface ParamField {
  nodeId: string;
  name: string;
  spec: ParamSpec;
  kind: ParamKind;
  required: boolean;
}

/** What a control holds: the checkbox a boolean, everything else text. */
export type Edit = string | boolean;

export const fieldId = ({ nodeId, name }: ParamField) => `${nodeId}/${name}`;

/** `undefined` for a shape the form does not render; its value is left as it is. */
export function paramKind(spec: ParamSpec): ParamKind | undefined {
  if (spec.type === "array") {
    return spec.items?.type === "string" ? "list" : undefined;
  }
  if (spec.type === "boolean" || spec.type === "integer") return spec.type;
  if (spec.type !== "string") return undefined;
  if (spec.enum) return "enum";
  return spec["x-replora-widget"] === "column" ? "column" : "text";
}

export function toEdit(kind: ParamKind, value: unknown): Edit {
  if (kind === "boolean") return value === true;
  if (Array.isArray(value)) return value.join("\n");
  return value === undefined || value === null ? "" : String(value);
}

/** `undefined` removes the parameter. A list is one item per line. */
function toValue(kind: ParamKind, edit: Edit) {
  if (typeof edit === "boolean") return edit;
  if (kind === "list") {
    const items = edit.split("\n").filter((line) => line !== "");
    return items.length ? items : undefined;
  }
  if (edit === "") return undefined;
  return kind === "integer" ? Number(edit) : edit;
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
