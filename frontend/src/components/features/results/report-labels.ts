import { useTranslations } from "next-intl";
import { nodeFileName } from "@/components/features/run-review/operation-labels";
import type { PreviewPage, ResultStatus } from "@/lib/api/results";
import type { Run } from "@/lib/api/runs";

export interface ComparedFiles {
  left?: string;
  right?: string;
}

/** The names of the input files a step's port is fed from, through any steps in between. */
function filesFeeding(run: Run, nodeId: string, port?: string): string[] {
  const name = nodeFileName(run, nodeId);
  if (name && !port) return [name];
  return run.definition.edges
    .filter(
      ({ target }) =>
        target.node_id === nodeId && (!port || target.port === port),
    )
    .flatMap(({ source }) => filesFeeding(run, source.node_id));
}

/** The two files a run compares, or nothing when a name would not tell them apart. */
export function comparedFiles(run: Run): ComparedFiles {
  const steps = run.definition.nodes.filter(
    (node) => node.operation.id === "compare",
  );
  if (steps.length !== 1) return {};
  const [left, right] = ["left", "right"].map((port) => [
    ...new Set(filesFeeding(run, steps[0].id, port)),
  ]);
  if (left.length !== 1 || right.length !== 1 || left[0] === right[0])
    return {};
  return { left: left[0], right: right[0] };
}

const LEFT = "left_";
/** `report_csv`'s columns after the key; the two amounts carry the compared column's name. */
const reportColumns = (value: string) => [
  "status",
  `${LEFT}${value}`,
  `right_${value}`,
  "difference",
  "left_file",
  "left_member",
  "left_row",
  "right_file",
  "right_member",
  "right_row",
  "operations",
];

/** Words for the comparison's statuses and columns; the downloaded file keeps its own. */
export function useReportLabels(files: ComparedFiles) {
  const t = useTranslations("results");
  const left = files.left ?? t("report.first");
  const right = files.right ?? t("report.second");

  const status = (key: ResultStatus) =>
    t(`statuses.${key}`, { file: key === "missing_left" ? left : right });

  /** The headers of a comparison report, or undefined for any other table. */
  function headers(columns: PreviewPage["columns"]) {
    const [key, ...names] = columns.map((column) => column.name);
    const value = names[1]?.slice(LEFT.length) ?? "";
    const expected = reportColumns(value);
    if (
      names.length !== expected.length ||
      names.some((name, index) => name !== expected[index])
    )
      return undefined;
    const side = (file: string, name: string) => [
      name,
      t("report.member", { file }),
      t("report.row", { file }),
    ];
    return [
      key,
      t("status"),
      t("report.value", { column: value, file: left }),
      t("report.value", { column: value, file: right }),
      t("report.difference"),
      ...side(left, t("report.firstFile")),
      ...side(right, t("report.secondFile")),
      t("lineage.operations"),
    ];
  }

  return { status, headers };
}
