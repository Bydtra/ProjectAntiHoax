import { Quote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { AnalysisClaim } from "@/features/analyses/types/analysis.types";

export interface ClaimSectionProps {
  claims: AnalysisClaim[];
  /** Kata kunci pencarian yang dideteksi backend (opsional). */
  keyword?: string | null;
}

export function ClaimSection({ claims, keyword }: ClaimSectionProps) {
  return (
    <Card className="shadow-soft">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-2xl">
          <Quote className="size-5 text-primary" aria-hidden="true" />
          Klaim yang diperiksa
        </CardTitle>
        <CardDescription>
          Pernyataan utama yang diekstrak dari gambar untuk dicocokkan dengan
          sumber referensi.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {claims.length === 0 ? (
          <p className="rounded-lg border border-border bg-background/70 px-4 py-3.5 text-sm text-muted-foreground">
            Tidak ada daftar klaim terpisah yang dilaporkan untuk pemeriksaan
            ini. Tinjau ringkasan kesimpulan dan penjelasan analisis di bawah.
          </p>
        ) : (
          <ol className="space-y-3.5">
            {claims.map((claim, index) => (
              <li
                key={claim.id}
                className="rounded-xl border border-border bg-background/60 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-muted-foreground">
                    Klaim #{index + 1}
                  </span>
                  {claim.assessment && (
                    <Badge variant="outline">{claim.assessment}</Badge>
                  )}
                </div>

                <blockquote className="font-editorial mt-2.5 text-lg leading-snug text-foreground">
                  &ldquo;{claim.text}&rdquo;
                </blockquote>

                {claim.explanation && (
                  <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                    {claim.explanation}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}

        {keyword && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-sm">
            <span className="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              Kata kunci
            </span>
            <Badge variant="outline">{keyword}</Badge>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
