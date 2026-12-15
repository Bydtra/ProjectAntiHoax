import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getVerdictMeta } from "@/components/result/verdict-config";
import type { Verdict } from "@/features/analyses/types/analysis.types";

export interface VerdictBadgeProps {
  verdict?: Verdict | string | null;
  /** Label tampilan khusus (mis. "HOAKS" dari backend); default memakai label verdict. */
  label?: string | null;
  className?: string;
}

function VerdictIcon({ verdictKey }: { verdictKey: Verdict }) {
  switch (verdictKey) {
    case "verified":
      return <CheckCircle2 aria-hidden="true" />;
    case "false":
      return <XCircle aria-hidden="true" />;
    case "misleading":
      return <AlertTriangle aria-hidden="true" />;
    case "unverified":
      return <HelpCircle aria-hidden="true" />;
    case "insufficient_evidence":
      return <Info aria-hidden="true" />;
  }
}

export function VerdictBadge({ verdict, label, className }: VerdictBadgeProps) {
  const meta = getVerdictMeta(verdict);

  return (
    <Badge variant={meta.badgeVariant} className={className}>
      <VerdictIcon verdictKey={meta.key} />
      {label || meta.label}
    </Badge>
  );
}
