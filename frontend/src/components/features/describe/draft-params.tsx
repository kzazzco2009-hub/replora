"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { operationTitleKey } from "@/components/features/run-review/operation-labels";
import { Button } from "@/components/ui/button";
import {
  updateDraft,
  useVersionedDraft,
  versionedDraftQueryKey,
  type VersionedDraft,
} from "@/lib/api/draft-update";
import { draftQueryKey, type Draft } from "@/lib/api/drafts";
import { mapProblem } from "@/lib/api/error-messages";
import { isApiError } from "@/lib/api/problem";
import { useOperations } from "@/lib/api/runs";
import { useMe } from "@/lib/api/use-me";
import { useFormatters } from "@/lib/use-formatters";
import { AddStep } from "./add-step";
import { ParamControl } from "./param-control";
import { insertStep, isRemovable, removeStep, tableLinks } from "./plan-steps";
import { unknownColumn } from "./formula-columns";
import { filterProblem, isFilterFieldShown } from "./filter-fields";
import {
  applyEdits,
  feedingColumns,
  fieldId,
  paramKind,
  toEdit,
  type Edit,
  type ParamField,
  type ParamSpec,
} from "./param-values";

type Operations = NonNullable<ReturnType<typeof useOperations>["data"]>;

function paramFields(draft: Draft, operations: Operations): ParamField[] {
  return draft.definition.nodes.flatMap<ParamField>((node) => {
    const schema = operations.find(
      (item) =>
        item.id === node.operation.id &&
        item.version === node.operation.version,
    )?.params_schema as
      | { properties?: Record<string, ParamSpec>; required?: string[] }
      | undefined;
    const entries = Object.entries(schema?.properties ?? {});
    return entries.flatMap<ParamField>(([name, spec]) => {
      const kind = paramKind(spec);
      if (!kind) return [];
      const required = schema?.required?.includes(name) ?? false;
      const field = {
        nodeId: node.id,
        operation: node.operation.id,
        name,
        spec,
        kind,
        required,
      };
      const port = spec["x-replora-port"];
      if (kind !== "columns" && kind !== "column" && kind !== "formula")
        return [field];
      // With no columns to pick from, the names are typed.
      const columns = feedingColumns(draft.definition, node.id, port);
      if (kind === "column" && !port && !columns.length) return [field];
      if (kind !== "columns") return [{ ...field, columns }];
      return [
        columns.length ? { ...field, columns } : { ...field, kind: "list" },
      ];
    });
  });
}

interface DraftParamsProps {
  draftId: string;
  onSaved: (draft: Draft) => void;
}

/** The plan's step settings, edited and saved back to the draft (P10.3). */
export function DraftParams({ draftId, onSaved }: DraftParamsProps) {
  const t = useTranslations();
  const wsId = useMe().data?.memberships[0]?.id;
  const draft = useVersionedDraft(wsId, draftId);
  const operations = useOperations();
  const error = draft.error ?? operations.error;

  if (error) {
    return (
      <div className="flex flex-col items-start gap-2">
        <FormAlert title={t("describe.params.loadError")} />
        <Button
          variant="secondary"
          onClick={() => {
            void draft.refetch();
            void operations.refetch();
          }}
        >
          {t("describe.params.retry")}
        </Button>
      </div>
    );
  }
  if (!wsId || !draft.data || !operations.data) return null;
  const fields = paramFields(draft.data.draft, operations.data);
  if (!fields.length && !tableLinks(draft.data.draft.definition).length)
    return null;

  return (
    <ParamsForm
      wsId={wsId}
      version={draft.data}
      fields={fields}
      operations={operations.data}
      onSaved={onSaved}
      reload={async () => (await draft.refetch()).data}
    />
  );
}

function ParamsForm({
  wsId,
  version: { draft, etag },
  fields,
  operations,
  onSaved,
  reload,
}: {
  wsId: string;
  version: VersionedDraft;
  fields: ParamField[];
  operations: Operations;
  onSaved: (draft: Draft) => void;
  reload: () => Promise<VersionedDraft | undefined>;
}) {
  const t = useTranslations();
  const { formatNumber } = useFormatters();
  const client = useQueryClient();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  // A scan read in the wrong language gives wrong text, so that choice is always in view.
  const [startOpen] = useState(
    !draft.validation.valid || fields.some(({ name }) => name === "language"),
  );
  const dirty = Object.keys(edits).length > 0;
  const columns = draft.definition.inputs.flatMap(
    (input) => input.columns ?? [],
  );

  const save = useMutation({
    mutationFn: (definition: Draft["definition"]) =>
      updateDraft(wsId, draft.id, definition, etag),
    onSuccess: (saved) => {
      client.setQueryData(versionedDraftQueryKey(wsId, draft.id), saved);
      client.setQueryData(draftQueryKey(wsId, draft.id), saved.draft);
      setEdits({});
      onSaved(saved.draft);
    },
  });
  /** A new step takes the focus, so its settings come next; after a removal, the list does. */
  const [focus, setFocus] = useState<string>();
  const steps = draft.definition.nodes.length;
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, steps]);
  /** A changed plan is saved at once, with the settings typed so far. */
  const edited = () => applyEdits(draft.definition, fields, edits);
  function add(operation: string, after: string) {
    const { version } = operations.find(({ id }) => id === operation)!;
    const next = insertStep(edited(), after, { id: operation, version });
    save.mutate(next.definition, {
      onSuccess: () => setFocus(`step-${next.nodeId}`),
    });
  }
  function remove(nodeId: string) {
    save.mutate(removeStep(edited(), nodeId), {
      onSuccess: () => setFocus("plan-steps"),
    });
  }
  const apiError = isApiError(save.error) ? save.error : null;
  const conflict = apiError?.problem.code === "PRECONDITION_FAILED";
  const problem = apiError && !conflict ? mapProblem(apiError.problem) : null;

  async function showLatest() {
    const latest = await reload();
    if (!latest) return;
    setEdits({});
    save.reset();
    onSaved(latest.draft);
  }

  const valueOf = (field: ParamField) =>
    edits[fieldId(field)] ??
    toEdit(
      field.kind,
      draft.definition.nodes.find(({ id }) => id === field.nodeId)?.params[
        field.name
      ] ?? field.spec.default,
    );
  const filterValues = (nodeId: string) =>
    Object.fromEntries(
      fields
        .filter((field) => field.nodeId === nodeId)
        .map((field) => [field.name, valueOf(field)]),
    );
  const shown = fields.filter(
    (field) =>
      field.operation !== "filter_rows" ||
      isFilterFieldShown(field.name, filterValues(field.nodeId)),
  );
  const filterError = (field: ParamField) =>
    field.operation === "filter_rows"
      ? filterProblem(field.name, filterValues(field.nodeId))
      : undefined;
  /** An AI plan may rename or make columns first, so only a template's plan is checked. */
  const missingColumn = (field: ParamField) =>
    field.kind === "formula" &&
    draft.planner === "template" &&
    field.columns?.length
      ? unknownColumn(String(valueOf(field)), field.columns)
      : undefined;
  /** A step before this one may have removed or renamed a picked column. */
  const goneColumn = (field: ParamField) =>
    (field.kind === "column" || field.kind === "columns") &&
    field.columns?.length
      ? [valueOf(field)]
          .flat()
          .map(String)
          .find((name) => name && !field.columns!.includes(name))
      : undefined;
  const blocked = shown.some(
    (field) => filterError(field) ?? missingColumn(field),
  );

  function errorFor(field: ParamField) {
    const { nodeId, name } = field;
    const problem = filterError(field);
    if (problem) return t(`describe.params.${problem}`);
    const column = missingColumn(field) ?? goneColumn(field);
    if (column) return t("describe.params.formulaColumn", { column });
    const found = draft.validation.errors.find(
      (issue) =>
        issue.code === "PARAM_INVALID" &&
        issue.node_id === nodeId &&
        issue.params?.field === name,
    );
    if (!found || `${nodeId}/${name}` in edits) return undefined;
    return t(
      found.params?.rule === "required"
        ? "describe.params.required"
        : field.kind === "formula"
          ? "describe.params.formulaInvalid"
          : "describe.params.invalid",
    );
  }

  return (
    <details
      open={startOpen}
      className="rounded-panel border border-line p-3 text-sm text-ink"
    >
      <summary
        id="plan-steps"
        className="min-h-11 cursor-pointer content-center font-semibold"
      >
        {t("describe.params.title")}
      </summary>
      <form
        noValidate
        className="mt-3 flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && !blocked && !save.isPending) save.mutate(edited());
        }}
      >
        <Columns inputs={draft.definition.inputs} />
        {draft.definition.nodes.map((node, index) => {
          const own = shown.filter((field) => field.nodeId === node.id);
          const removable = isRemovable(draft.definition, node.id);
          if (!own.length && !removable) return null;
          const title = operationTitleKey(node.operation.id);
          return (
            <fieldset
              key={node.id}
              id={`step-${node.id}`}
              tabIndex={-1}
              className="flex flex-col gap-3"
            >
              <legend className="mb-2 font-medium">
                {t("describe.params.step", {
                  number: formatNumber(index + 1),
                  step: title ? t(title) : node.id,
                })}
              </legend>
              {own.map((field) => (
                <ParamControl
                  key={field.name}
                  field={field}
                  columns={columns}
                  error={errorFor(field)}
                  value={valueOf(field)}
                  onChange={(value) => {
                    save.reset();
                    setEdits((all) => ({ ...all, [fieldId(field)]: value }));
                  }}
                />
              ))}
              {removable ? (
                <Button
                  variant="secondary"
                  className="self-start"
                  disabled={save.isPending || conflict || blocked}
                  aria-label={t("describe.steps.removeStep", {
                    number: formatNumber(index + 1),
                    step: title ? t(title) : node.id,
                  })}
                  onClick={() => remove(node.id)}
                >
                  {t("describe.steps.remove")}
                </Button>
              ) : null}
            </fieldset>
          );
        })}
        <AddStep
          definition={draft.definition}
          disabled={save.isPending || conflict || blocked}
          onAdd={add}
        />
        {conflict ? (
          <div className="flex flex-col items-start gap-2">
            <FormAlert title={t("describe.params.conflict")} />
            <Button variant="secondary" onClick={() => void showLatest()}>
              {t("describe.params.reload")}
            </Button>
          </div>
        ) : save.isError ? (
          <FormAlert
            title={t(problem?.messageKey ?? "errors.network")}
            correlationId={problem?.correlationId ?? undefined}
            correlationIdLabel={t("errorView.reference")}
          />
        ) : null}
        <p role="status">
          {dirty
            ? t("describe.params.unsaved")
            : save.isSuccess
              ? t(
                  draft.validation.valid
                    ? "describe.params.saved"
                    : "describe.params.savedInvalid",
                )
              : null}
        </p>
        <Button
          type="submit"
          className="self-start"
          disabled={!dirty || blocked || save.isPending || conflict}
          aria-busy={save.isPending}
        >
          {t("describe.params.save")}
        </Button>
      </form>
    </details>
  );
}

/** The column names in each file, so a typed setting can match one exactly. */
function Columns({ inputs }: { inputs: Draft["definition"]["inputs"] }) {
  const t = useTranslations("describe.params");
  const named = inputs.filter((input) => input.columns?.length);
  if (!named.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium">{t("columns")}</p>
      {named.map((input) => (
        <ul
          key={input.name}
          aria-label={input.label ?? input.name}
          className="flex list-none flex-wrap items-center gap-2 p-0"
        >
          <li className="text-ink-muted">
            <bdi>{input.label ?? input.name}</bdi>
          </li>
          {input.columns!.map((column) => (
            <li
              key={column}
              className="rounded-control border border-line px-2"
            >
              <bdi className="wrap-anywhere">{column}</bdi>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
