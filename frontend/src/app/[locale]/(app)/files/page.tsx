"use client";

import { FileQuestionMark, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  DeleteFileDialog,
  type FileToDelete,
} from "@/components/features/files/delete-file-dialog";
import {
  FileCards,
  type ListedFile,
} from "@/components/features/files/file-cards";
import { NewRunLink } from "@/components/features/new-run-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, type TableColumn } from "@/components/ui/table";
import { mapProblem } from "@/lib/api/error-messages";
import { useFiles } from "@/lib/api/files";
import { isApiError } from "@/lib/api/problem";
import {
  FILE_TYPES,
  fileTypeIcon,
  isFileType,
  useFileTypeLabel,
  type FileType,
} from "@/lib/files/types";
import { useMe } from "@/lib/api/use-me";
import { useCan } from "@/lib/use-can";
import FilesLoading from "./loading";
import { useFormatters } from "@/lib/use-formatters";
import { useMounted } from "@/lib/use-mounted";
import { DateTime } from "@/components/ui/date-time";

function FilesError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations();
  const key = isApiError(error)
    ? mapProblem(error.problem).messageKey
    : "errors.generic";
  return (
    <ErrorState
      title={t(key)}
      action={
        <Button variant="secondary" onClick={retry}>
          {t("runReview.retry")}
        </Button>
      }
    />
  );
}

function FilesList({
  workspaceId,
  canDelete,
}: {
  workspaceId: string;
  canDelete: boolean;
}) {
  const t = useTranslations("fileList");
  const mounted = useMounted();
  const [asking, setAsking] = useState<FileToDelete | null>(null);
  const [deleted, setDeleted] = useState<FileToDelete | null>(null);
  const deletedRef = useRef<HTMLParagraphElement>(null);
  // The row and its button are gone, so focus goes to what happened.
  useEffect(() => {
    if (deleted) deletedRef.current?.focus();
  }, [deleted]);
  const label = useFileTypeLabel();
  const [type, setType] = useState<FileType | "">("");
  const query = useFiles(workspaceId, type || undefined);
  const retry = query.isFetchNextPageError
    ? query.fetchNextPage
    : query.refetch;
  const { formatBytes } = useFormatters();

  const columns = [
    { key: "name", header: t("name"), rowHeader: true },
    { key: "type", header: t("type") },
    { key: "size", header: t("size"), numeric: true },
    { key: "created", header: t("created"), align: "end" },
    ...(canDelete
      ? [
          {
            key: "actions",
            header: <span className="sr-only">{t("actions")}</span>,
            align: "end" as const,
          },
        ]
      : []),
  ] satisfies TableColumn[];

  // One list, shown as a table from `md` up and as cards below it.
  const files: ListedFile[] = (query.data?.pages ?? []).flatMap(({ items }) =>
    items.map((file) => {
      const type = file.detected_type;
      const known = isFileType(type);
      const Icon = known ? fileTypeIcon(type) : FileQuestionMark;
      return {
        id: file.id,
        name: file.display_name,
        type: (
          <span className="inline-flex items-center gap-2">
            <Icon aria-hidden="true" size={16} />
            {known ? label(type) : t("unknown")}
          </span>
        ),
        size: formatBytes(file.size),
        created: <DateTime value={file.created_at} />,
        actions: canDelete && (
          <Button
            variant="secondary"
            aria-label={t("deleteNamed", { name: file.display_name })}
            onClick={() => setAsking({ id: file.id, name: file.display_name })}
          >
            <Trash2 aria-hidden="true" size={16} />
            {t("delete")}
          </Button>
        ),
      };
    }),
  );
  const rows = files.map(({ id, name, ...cells }) => ({
    id,
    cells: {
      name: <bdi className="whitespace-pre-wrap wrap-anywhere">{name}</bdi>,
      ...cells,
    },
  }));

  return (
    <>
      <label className="grid gap-1">
        {t("filter")}
        <select
          className="rounded-control border border-line bg-surface px-3 [inline-size:min(100%,16rem)] [min-block-size:44px] focus-visible:outline-2 focus-visible:outline-focus-ring"
          disabled={!mounted}
          value={type}
          onChange={(event) =>
            setType(event.currentTarget.value as FileType | "")
          }
        >
          <option value="">{t("all")}</option>
          {FILE_TYPES.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </label>
      {deleted && (
        <p ref={deletedRef} role="status" tabIndex={-1} className="text-sm">
          {t.rich("deleted", {
            name: () => <bdi className="wrap-anywhere">{deleted.name}</bdi>,
          })}
        </p>
      )}
      {asking && (
        <DeleteFileDialog
          workspaceId={workspaceId}
          file={asking}
          onClose={() => setAsking(null)}
          onDeleted={(file) => {
            setAsking(null);
            setDeleted(file);
          }}
        />
      )}
      {query.data && !type && rows.length === 0 ? (
        <EmptyState
          title={t("empty")}
          description={t("emptyHint")}
          action={<NewRunLink label={t("emptyAction")} />}
        />
      ) : (
        (query.data || query.isPending) && (
          <>
            {/* With no files, the table shows loading and "no results" at every width. */}
            <div className={files.length ? "hidden md:block" : undefined}>
              <Table
                caption={t("caption")}
                hideCaption
                stickyColumn
                columns={columns}
                rows={rows}
                loading={
                  query.isPending && (
                    <Skeleton variant="table-rows" aria-label={t("loading")} />
                  )
                }
                emptyState={<EmptyState title={t("noResults")} />}
              />
            </div>
            {files.length > 0 && (
              <FileCards label={t("caption")} files={files} />
            )}
          </>
        )
      )}
      {query.isError && (
        <FilesError error={query.error} retry={() => void retry()} />
      )}
      {!query.isError && query.hasNextPage && (
        <Button
          variant="secondary"
          className="self-start motion-reduce:transition-none"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          {t("more")}
        </Button>
      )}
    </>
  );
}

export default function FilesPage() {
  const t = useTranslations();
  const me = useMe();
  const workspaceId = me.data?.memberships[0]?.id;
  const canDelete = useCan("files.delete", workspaceId);
  if (me.isPending) return <FilesLoading />;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("nav.files")}</h1>
      {workspaceId ? (
        <FilesList workspaceId={workspaceId} canDelete={canDelete} />
      ) : me.isError ? (
        <FilesError error={me.error} retry={() => void me.refetch()} />
      ) : (
        <EmptyState title={t("fileList.noWorkspace")} />
      )}
    </div>
  );
}
