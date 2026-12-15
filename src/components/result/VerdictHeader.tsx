import { useEffect, useRef, useState } from "react";
import { Calendar, Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VerdictBadge } from "@/components/result/VerdictBadge";
import { getVerdictMeta } from "@/components/result/verdict-config";
import type { Analysis } from "@/features/analyses/types/analysis.types";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface VerdictHeaderProps {
  analysis: Analysis;
}

export function VerdictHeader({ analysis }: VerdictHeaderProps) {
  const meta = getVerdictMeta(analysis.verdict);
  const timestamp = formatDateTime(analysis.completed_at ?? analysis.created_at);

  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [liveMessage, setLiveMessage] = useState("");
  const lastAnnouncementRef = useRef("");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const announceCopy = (ok: boolean) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    let message = ok ? "Tautan disalin" : "Gagal menyalin tautan";
    if (message === lastAnnouncementRef.current) {
      message += "\u00A0";
    }
    lastAnnouncementRef.current = message;

    setCopyState(ok ? "copied" : "failed");
    setLiveMessage(message);

    timerRef.current = window.setTimeout(() => {
      setCopyState("idle");
      setLiveMessage("");
    }, 2400);
  };

  const handleCopyLink = async () => {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      announceCopy(true);
    } catch {
      announceCopy(false);
    }
  };

  return (
    <header
      className={cn(
        "rounded-2xl border bg-surface p-6 shadow-card sm:p-8",
        meta.accentBorderClass,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <VerdictBadge
            verdict={analysis.verdict}
            label={analysis.verdict_label}
            className="px-3 py-1 text-xs"
          />
          {timestamp && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Calendar className="size-3.5" aria-hidden="true" />
              {timestamp}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-border bg-background px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
            ID: {analysis.id}
          </span>
          <div className="relative inline-flex items-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void handleCopyLink();
              }}
            >
              {copyState === "copied" ? (
                <Check className="size-3.5 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              {copyState === "copied"
                ? "Tersalin"
                : copyState === "failed"
                  ? "Gagal salin"
                  : "Salin tautan"}
            </Button>
            {/* Live region intentionally kept outside button per accessibility guidelines */}
            <span className="sr-only" role="status" aria-live="polite">
              {liveMessage}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        <h1 className="font-editorial text-3xl leading-tight font-normal tracking-tight text-foreground sm:text-4xl">
          {meta.headline}
        </h1>

        <div
          className={cn(
            "rounded-xl border px-4 py-3.5 text-sm leading-relaxed text-foreground sm:text-base",
            meta.accentBorderClass,
            meta.accentBgClass,
          )}
        >
          <p className="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            Ringkasan kesimpulan
          </p>
          <p className="mt-1">
            {analysis.summary || meta.description}
          </p>
        </div>
      </div>
    </header>
  );
}
