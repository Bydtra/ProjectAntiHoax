import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  FileSearch,
  History,
  Info,
  Lock,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import { AnalysisStatus } from "@/components/analysis/AnalysisStatus";
import { Container } from "@/components/layout/PageContainer";
import { Section } from "@/components/layout/Section";
import { ClaimSection } from "@/components/result/ClaimSection";
import { ExplanationSection } from "@/components/result/ExplanationSection";
import { SourceList } from "@/components/result/SourceList";
import { VerdictHeader } from "@/components/result/VerdictHeader";
import { getVerdictMeta } from "@/components/result/verdict-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalysis } from "@/features/analyses/hooks/useAnalysis";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { useDocumentTitle } from "@/hooks/use-document-title";

function ResultLoadingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat hasil pemeriksaan">
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-7 w-44 rounded-md" />
          </div>
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </CardHeader>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="space-y-2">
              <Skeleton className="h-7 w-52" />
              <Skeleton className="h-4 w-72" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-24 w-full rounded-xl" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-2">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-64" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader className="space-y-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-md" />
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}

export function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isLoading, isFetching, refetch } = useAnalysis(id);

  const pageTitle = (() => {
    if (isLoading) return "Memuat Pemeriksaan";
    if (error?.status === 404) return "Pemeriksaan Tidak Ditemukan";
    if (error?.status === 401 || error?.status === 403) return "Akses Ditolak";
    if (error) return "Kendala Memuat Pemeriksaan";
    if (!data) return "Pemeriksaan";
    if (data.status === "queued" || data.status === "processing") {
      return "Memeriksa Informasi";
    }
    if (data.status === "failed") return "Pemeriksaan Gagal";
    return `Hasil: ${getVerdictMeta(data.verdict).label}`;
  })();

  useDocumentTitle(pageTitle);

  return (
    <Section spacing="sm" className="pb-16 sm:pb-20">
      <Container className="space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/history"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke riwayat
          </Link>

          {env.useMockApi && (
            <Badge variant="info" className="text-[11px]">
              Mode simulasi (mock API)
            </Badge>
          )}
        </div>

        {/* Loading state */}
        {isLoading && <ResultLoadingSkeleton />}

        {/* 404 Not Found state */}
        {!isLoading && error?.status === 404 && (
          <Card className="mx-auto max-w-2xl">
            <CardHeader className="space-y-3">
              <Badge variant="muted" className="w-fit">
                <FileSearch aria-hidden="true" />
                404 · Tidak ditemukan
              </Badge>
              <CardTitle className="text-2xl sm:text-3xl">
                Hasil pemeriksaan tidak ditemukan
              </CardTitle>
              <CardDescription className="text-base">
                Pemeriksaan dengan ID{" "}
                <span className="font-mono text-xs text-foreground">{id}</span>{" "}
                tidak tersedia, mungkin telah kedaluwarsa, atau belum pernah
                dibuat pada sesi ini.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/analyze">
                  <UploadCloud className="size-4" aria-hidden="true" />
                  Periksa gambar baru
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link to="/history">Lihat riwayat</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {/* 401 / 403 Forbidden state */}
        {!isLoading && (error?.status === 401 || error?.status === 403) && (
          <Card className="mx-auto max-w-2xl border-warning-border">
            <CardHeader className="space-y-3">
              <Badge variant="warning" className="w-fit">
                <Lock aria-hidden="true" />
                Akses terbatas
              </Badge>
              <CardTitle className="text-2xl sm:text-3xl">
                Anda tidak memiliki akses ke hasil ini
              </CardTitle>
              <CardDescription className="text-base">
                {error.message ||
                  "Hasil pemeriksaan ini bersifat privat atau sesi akses Anda telah berakhir."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/analyze">Periksa gambar baru</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link to="/">Kembali ke beranda</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Network / Server / Generic Error state */}
        {!isLoading &&
          error &&
          error.status !== 404 &&
          error.status !== 401 &&
          error.status !== 403 && (
            <Card className="mx-auto max-w-2xl border-danger-border">
              <CardHeader className="space-y-3">
                <Badge variant="danger" className="w-fit">
                  <AlertTriangle aria-hidden="true" />
                  Gagal memuat data
                </Badge>
                <CardTitle className="text-2xl sm:text-3xl">
                  Terjadi kendala saat mengambil hasil pemeriksaan
                </CardTitle>
                <CardDescription className="text-base">
                  {error.message}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  disabled={isFetching}
                  onClick={() => {
                    void refetch();
                  }}
                >
                  <RefreshCw
                    className={
                      isFetching
                        ? "size-4 motion-safe:animate-spin"
                        : "size-4"
                    }
                    aria-hidden="true"
                  />
                  Coba muat ulang
                </Button>
                <Button asChild variant="secondary">
                  <Link to="/analyze">Periksa gambar lain</Link>
                </Button>
              </CardContent>
            </Card>
          )}

        {/* Queued / Processing / Failed states */}
        {!isLoading &&
          !error &&
          data &&
          (data.status === "queued" ||
            data.status === "processing" ||
            data.status === "failed") && (
            <div className="mx-auto max-w-3xl">
              <AnalysisStatus
                analysis={data}
                isFetching={isFetching}
                onRetryCheck={() => {
                  void refetch();
                }}
              />
            </div>
          )}

        {/* Completed Result state (supports full & partial data) */}
        {!isLoading && !error && data && data.status === "completed" && (
          <div className="space-y-6">
            <VerdictHeader analysis={data} />

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              {/* Main Evidence Column */}
              <div className="space-y-6">
                <ClaimSection claims={data.claims ?? []} keyword={data.keyword} />
                <ExplanationSection analysis={data} />
                <SourceList sources={data.sources ?? []} />

                {/* Catatan Keterbatasan */}
                <Card className="border-border bg-background/70 shadow-none">
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Info
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      Catatan keterbatasan
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                    <p>
                      {data.limitations_note ||
                        "Hasil pemeriksaan ini dihasilkan secara otomatis berdasarkan teks yang terbaca dari gambar dan referensi daring yang tersedia saat pemeriksaan dilakukan. Analisis AI dapat keliru atau tertinggal dari perkembangan terbaru."}
                    </p>
                    <p>
                      Jangan jadikan status ini sebagai kepastian mutlak atau
                      nasihat resmi. Selalu buka tautan sumber asli untuk
                      memastikan konteks secara utuh.
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Side Context & Actions Column */}
              <aside aria-label="Ringkasan pemeriksaan" className="space-y-5 lg:sticky lg:top-24">
                {data.image?.preview_url && (
                  <Card className="shadow-soft">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">
                        Gambar yang diperiksa
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-hidden rounded-lg border border-border bg-background/70 p-2">
                        <img
                          src={data.image.preview_url}
                          alt="Gambar yang diunggah untuk pemeriksaan ini"
                          className="max-h-60 w-full rounded-sm object-contain"
                        />
                      </div>
                    </CardContent>
                  </Card>
                )}

                <Card className="shadow-soft">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      Ringkasan data
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <dl className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <dt className="text-muted-foreground">Klaim terdeteksi</dt>
                        <dd className="font-medium text-foreground">
                          {data.claims?.length ?? 0}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <dt className="text-muted-foreground">Sumber referensi</dt>
                        <dd className="font-medium text-foreground">
                          {data.sources?.length ?? 0}
                        </dd>
                      </div>
                      {formatDateTime(data.completed_at ?? data.created_at) && (
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-muted-foreground">Diperiksa</dt>
                          <dd className="text-right text-xs font-medium text-foreground">
                            {formatDateTime(data.completed_at ?? data.created_at)}
                          </dd>
                        </div>
                      )}
                    </dl>

                    <div className="flex flex-col gap-2 pt-3">
                      <Button asChild className="w-full">
                        <Link to="/analyze">
                          <UploadCloud className="size-4" aria-hidden="true" />
                          Periksa gambar lain
                        </Link>
                      </Button>
                      <Button asChild variant="secondary" className="w-full">
                        <Link to="/history">
                          <History className="size-4" aria-hidden="true" />
                          Lihat riwayat
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </aside>
            </div>
          </div>
        )}
      </Container>
    </Section>
  );
}
