import { apiFetch, ApiClientError } from "@/lib/api-client";
import { env } from "@/lib/env";
import { cekHoaks } from "@/features/analyses/api/cek-hoaks";
import {
  getLocalAnalysis,
  listLocalAnalyses,
} from "@/features/analyses/api/local-analyses";
import {
  createMockAnalysis,
  getMockAnalysis,
  listMockAnalyses,
} from "@/features/analyses/api/mock-analyses";
import { analysisResponseSchema } from "@/features/analyses/schemas/analysis-response.schema";
import type {
  AnalysesHistoryParams,
  AnalysesHistoryResponse,
  Analysis,
  CreateAnalysisResponse,
} from "@/features/analyses/types/analysis.types";

export interface CreateAnalysisInput {
  /** Screenshot/foto yang diperiksa (opsional jika `text` terisi). */
  image?: File | null;
  /** Teks berita/pesan yang diperiksa (opsional jika `image` dipilih). */
  text?: string;
  language?: string;
}

export async function createAnalysis(
  input: CreateAnalysisInput,
): Promise<CreateAnalysisResponse> {
  if (env.useMockApi) {
    return createMockAnalysis(input.image ?? undefined);
  }

  // Backend FastAPI: POST /api/cek-hoaks (FormData: teks?, gambar?)
  return cekHoaks({ text: input.text, image: input.image });
}

export async function getAnalysis(id: string): Promise<Analysis> {
  if (env.useMockApi) {
    const analysis = await getMockAnalysis(id);
    if (!analysis) {
      throw new ApiClientError(
        "Pemeriksaan tidak ditemukan pada sesi mock saat ini.",
        404,
        "NOT_FOUND",
      );
    }
    return analysis;
  }

  // Hasil /api/cek-hoaks dikembalikan langsung oleh backend dan disimpan di sesi browser.
  const local = getLocalAnalysis(id);
  if (local) return local;

  const raw = await apiFetch<unknown>(`/analyses/${encodeURIComponent(id)}`);
  const parsed = analysisResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError(
      "Data hasil pemeriksaan dari server tidak sesuai format yang diharapkan.",
      502,
      "INVALID_API_CONTRACT",
    );
  }

  return parsed.data;
}

export async function listAnalyses(
  params: AnalysesHistoryParams = {},
): Promise<AnalysesHistoryResponse> {
  if (env.useMockApi) {
    return listMockAnalyses(params);
  }

  // Backend belum menyediakan endpoint riwayat: tampilkan hasil pemeriksaan sesi ini.
  return listLocalAnalyses(params);
}

/**
 * Optional endpoint ready when backend supports deleting an analysis.
 */
export async function deleteAnalysis(id: string): Promise<void> {
  if (env.useMockApi) {
    return;
  }

  await apiFetch<void>(`/analyses/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
