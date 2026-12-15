export type AnalysisStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed";

export type Verdict =
  | "verified"
  | "false"
  | "misleading"
  | "unverified"
  | "insufficient_evidence";

export interface AnalysisSource {
  id: string;
  title: string;
  publisher?: string | null;
  url: string;
  published_at?: string | null;
  accessed_at?: string | null;
  relevance_note?: string | null;
}

export interface AnalysisClaim {
  id: string;
  text: string;
  assessment?: string | null;
  explanation?: string | null;
}

export interface Analysis {
  id: string;
  status: AnalysisStatus;
  progress_stage?: string | null;
  verdict?: Verdict | null;
  summary?: string | null;
  explanation?: string | null;
  /** Kata kunci pencarian yang dideteksi backend (opsional). */
  keyword?: string | null;
  /** Label status asli dari backend, mis. "HOAKS", "FAKTA", "BELUM TERVERIFIKASI". */
  verdict_label?: string | null;
  supporting_evidence?: string[] | null;
  contradicting_evidence?: string[] | null;
  limitations_note?: string | null;
  image?: {
    preview_url?: string | null;
    mime_type?: string | null;
  } | null;
  claims: AnalysisClaim[];
  sources: AnalysisSource[];
  created_at: string;
  completed_at?: string | null;
  error_code?: string | null;
  error_message?: string | null;
  retryable?: boolean | null;
}

export interface CreateAnalysisResponse {
  id: string;
  status: AnalysisStatus;
}

export interface AnalysesHistoryParams {
  search?: string;
  verdict?: Verdict | "all";
  page?: number;
  perPage?: number;
}

export interface AnalysesHistoryMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface AnalysesHistoryResponse {
  items: Analysis[];
  meta: AnalysesHistoryMeta;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
