import { z } from "zod";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { saveLocalAnalysis } from "@/features/analyses/api/local-analyses";
import type {
  Analysis,
  CreateAnalysisResponse,
  Verdict,
} from "@/features/analyses/types/analysis.types";

/** Respons `POST /api/cek-hoaks` dari backend/scraper.py. */
const cekHoaksResponseSchema = z.object({
  klaim: z.string().nullish().catch(null),
  keyword: z.string().nullish().catch(null),
  status: z.string().nullish().catch(null),
  penjelasan: z.string().nullish().catch(null),
  referensi: z
    .array(
      z.object({
        judul: z.string().nullish().catch(null),
        url: z.string(),
      }),
    )
    .nullish()
    .catch(null),
});

type CekHoaksResponse = z.infer<typeof cekHoaksResponseSchema>;

export interface CekHoaksInput {
  text?: string;
  image?: File | null;
}

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

/** Waktu tunggu panjang: backend menjalankan LLM + scraping sumber secara berurutan. */
const CEK_HOAKS_TIMEOUT_MS = 180_000;

const STATUS_MAP: Record<string, { verdict: Verdict; label: string }> = {
  HOAKS: { verdict: "false", label: "HOAKS" },
  FAKTA: { verdict: "verified", label: "FAKTA" },
  "BELUM TERVERIFIKASI": { verdict: "unverified", label: "BELUM TERVERIFIKASI" },
};

function resolveStatus(rawStatus?: string | null) {
  const key = (rawStatus ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  return STATUS_MAP[key] ?? STATUS_MAP["BELUM TERVERIFIKASI"];
}

function generateId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `cek_${Date.now().toString(36)}_${randomPart}`;
}

function toAnalysis(
  data: CekHoaksResponse,
  input: CekHoaksInput,
  id: string,
): Analysis {
  const { verdict, label } = resolveStatus(data.status);
  const nowIso = new Date().toISOString();
  const klaim = (data.klaim ?? "").trim() || (input.text ?? "").trim();

  return {
    id,
    status: "completed",
    progress_stage: null,
    verdict,
    verdict_label: label,
    keyword: data.keyword?.trim() || null,
    summary: null,
    explanation: data.penjelasan?.trim() || null,
    image: input.image
      ? {
          preview_url: URL.createObjectURL(input.image),
          mime_type: input.image.type || null,
        }
      : null,
    claims: klaim
      ? [{ id: `${id}_claim_1`, text: klaim, assessment: label }]
      : [],
    sources: (data.referensi ?? [])
      .filter((ref) => ref.url.trim().length > 0)
      .map((ref, index) => ({
        id: `${id}_src_${index + 1}`,
        title: ref.judul?.trim() || ref.url,
        url: ref.url.trim(),
      })),
    created_at: nowIso,
    completed_at: nowIso,
  };
}

/**
 * Mengirim FormData ke `POST /api/cek-hoaks` dengan field `teks` (opsional) dan
 * `gambar` (opsional). Content-Type TIDAK di-set manual agar browser mengisi
 * boundary multipart/form-data otomatis.
 */
export async function cekHoaks(
  input: CekHoaksInput,
): Promise<CreateAnalysisResponse> {
  const teks = input.text?.trim();
  if (!teks && !input.image) {
    throw new ApiClientError(
      "Masukkan teks berita atau unggah gambar terlebih dahulu.",
      400,
      "EMPTY_INPUT",
    );
  }

  const formData = new FormData();
  if (teks) formData.append("teks", teks);
  if (input.image) formData.append("gambar", input.image);

  const raw = await apiFetch<unknown>(`${API_BASE}/api/cek-hoaks`, {
    method: "POST",
    body: formData,
    timeoutMs: CEK_HOAKS_TIMEOUT_MS,
    credentials: "omit",
    exposeServerDetail: true,
  });

  const parsed = cekHoaksResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError(
      "Respons pemeriksaan dari server tidak sesuai format yang diharapkan.",
      502,
      "INVALID_API_CONTRACT",
    );
  }

  const id = generateId();
  const analysis = toAnalysis(parsed.data, input, id);
  saveLocalAnalysis(analysis);

  return { id, status: analysis.status };
}
