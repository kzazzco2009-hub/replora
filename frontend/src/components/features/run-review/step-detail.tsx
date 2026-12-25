"use client";

import { useTranslations } from "next-intl";
import { LazySheet as Sheet } from "@/components/ui/lazy-overlays";
import type { ReactNode } from "react";
import type { Operation, Run } from "@/lib/api/runs";
import { useFormatters } from "@/lib/use-formatters";
import { StepSettings } from "./step-settings";

export interface Station {
  id: string;
  title: string;
  fileName?: string | null;
  operation?: Operation;
  params: Run["definition"]["nodes"][number]["params"];
}

function Ports({ operation }: { operation?: Operation }) {
  const t = useTranslations("runReview");
  const { formatNumber } = useFormatters();
  // `in_0`, `in_1`, ... (a multi-table operation) read "Table 1", "Table 2". A port
  // without a label (a new operation) shows its id.
  const portLabel = (name: string) => {
    const index = /^in_(\d+)$/.exec(name)?.[1];
    if (index !== undefined) {
      return t("ports.numbered", { n: formatNumber(Number(index) + 1) });
    }
    return t.has(`ports.${name}`) ? t(`ports.${name}`) : name;
  };
  return (
    <dl className="flex flex-col gap-2 text-sm">
      {(["inputs", "outputs"] as const).map((kind) => (
        <div key={kind}>
          <dt className="font-medium">{t(kind)}</dt>
          <dd className="break-all">
            {operation?.[kind].length
              ? operation[kind].map((port) => (
                  <div key={port.name}>
                    <bdi>{portLabel(port.name)}</bdi>
                  </div>
                ))
              : t("noPorts")}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One station's detail: a side panel, or a bottom sheet on a phone (P10.3). */
export function StepDetail({
  station,
  position,
  total,
  open,
  onClose,
  returnFocus,
  children,
}: {
  station?: Station;
  position: number;
  total: number;
  open: boolean;
  onClose: () => void;
  returnFocus: () => void;
  /** The station's warnings and review issues. */
  children: ReactNode;
}) {
  const t = useTranslations("runReview");
  const { formatNumber } = useFormatters();
  if (!station) return null;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={station.title}
      closeLabel={t("close")}
      bottomOnPhone
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        returnFocus();
      }}
    >
      <p className="text-sm text-ink-muted">
        {t("stepOf", {
          position: formatNumber(position),
          total: formatNumber(total),
        })}
      </p>
      {station.fileName && (
        <p className="text-sm wrap-anywhere">
          <bdi>{station.fileName}</bdi>
        </p>
      )}
      {station.operation && (
        <StepSettings operation={station.operation} params={station.params} />
      )}
      <Ports operation={station.operation} />
      {children}
    </Sheet>
  );
}
