import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  Image as ImageIcon,
  Quote,
} from "lucide-react";
import { VerdictBadge } from "@/components/result/VerdictBadge";
import { Badge } from "@/components/ui/badge";
import type { Analysis } from "@/features/analyses/types/analysis.types";
import { formatDateTime } from "@/lib/format";

export interface HistoryItemProps {
  analysis: Analysis;
}

function getAnalysisHeadline(analysis: Analysis): string {
  const firstClaim = analysis.claims?.[0]?.text?.trim();
  if (firstClaim) return firstClaim;
  if (analysis.summary?.trim()) return analysis.summary.trim();
  if (analysis.status === "failed") {
    return (
      analysis.error_message?.trim() ||
      "Pemeriksaan tidak dapat diselesaikan"
    );
  }
  if (analysis.status === "queued" || analysis.status === "processing") {
    return (
      analysis.progress_stage?.trim() ||
      "Pemeriksaan gambar sedang berlangsung"
    );
  }
  return `Pemeriksaan ${analysis.id}`;
}

function renderStatusBadge(analysis: Analysis) {
  if (analysis.status === "completed") {
    return (
      <VerdictBadge
        verdict={analysis.verdict}
        label={analysis.verdict_label}
      />
    );
  }

  if (analysis.status === "failed") {
    return (
      <Badge variant="danger">
        <AlertCircle aria-hidden="true" />
        Gagal diproses
      </Badge>
    );
  }

  return (
    <Badge variant="info">
      <Clock aria-hidden="true" />
      {analysis.status === "queued" ? "Dalam antrean" : "Sedang diproses"}
    </Badge>
  );
}

export function HistoryItem({ analysis }: HistoryItemProps) {
  const headline = getAnalysisHeadline(analysis);
  const timestamp = formatDateTime(analysis.completed_at ?? analysis.created_at);
  const claimsCount = analysis.claims?.length ?? 0;
  const sourcesCount = analysis.sources?.length ?? 0;

  return (
    <article className="group rounded-xl border border-border bg-surface p-4 shadow-soft transition-[border-color,box-shadow] duration-200 hover:border-border-strong hover:shadow-card sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* Thumbnail (only if provided & permitted by backend) */}
        <div className="h-36 w-full shrink-0 overflow-hidden rounded-lg border border-border bg-background/70 sm:h-24 sm:w-28">
          {analysis.image?.preview_url ? (
            <img
              src={analysis.image.preview_url}
              alt={`Thumbnail pemeriksaan ${analysis.id}`}
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <div
              className="grid size-full place-items-center text-muted"
              aria-hidden="true"
            >
              <ImageIcon className="size-6 opacity-70" />
            </div>
          )}
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {renderStatusBadge(analysis)}
              {timestamp && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Calendar className="size-3.5" aria-hidden="true" />
                  {timestamp}
                </span>
              )}
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              {analysis.id}
            </span>
          </div>

          <h2 className="font-editorial line-clamp-2 text-lg leading-snug font-medium text-foreground sm:text-xl">
            <Link
              to={`/analysis/${analysis.id}`}
              className="underline-offset-4 hover:text-primary hover:underline"
            >
              {headline}
            </Link>
          </h2>

          {analysis.summary && analysis.claims?.[0]?.text && (
            <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {analysis.summary}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <Quote className="size-3.5 text-primary" aria-hidden="true" />
                {claimsCount} klaim
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                {sourcesCount} sumber
              </span>
            </div>

            <Link
              to={`/analysis/${analysis.id}`}
              className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
            >
              Lihat detail
              <span className="sr-only"> pemeriksaan {analysis.id}</span>
              <ArrowRight
                className="size-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
