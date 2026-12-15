import type {
  AnalysesHistoryParams,
  AnalysesHistoryResponse,
  Analysis,
} from "@/features/analyses/types/analysis.types";

/**
 * Penyimpanan hasil pemeriksaan dari backend FastAPI (`POST /api/cek-hoaks`).
 * Backend memberi hasil langsung (sinkron) dan belum memiliki endpoint riwayat,
 * sehingga hasil disimpan di memori + sessionStorage (hanya teks, tanpa gambar)
 * agar halaman hasil & riwayat tetap berfungsi selama sesi tab berjalan.
 */
const STORAGE_KEY = "antihoax.local-analyses.v1";
const MAX_STORED = 50;

const store = new Map<string, Analysis>();
let hydrated = false;

function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const items = JSON.parse(raw) as Analysis[];
    for (const item of items) {
      if (item && typeof item.id === "string") store.set(item.id, item);
    }
  } catch {
    // Abaikan data sesi yang rusak.
  }
}

function persist() {
  try {
    const items = Array.from(store.values())
      .slice(-MAX_STORED)
      // Jangan simpan tautan pratinjau gambar (blob URL tidak berlaku setelah reload).
      .map((item) => ({ ...item, image: null }));
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // sessionStorage tidak tersedia / penuh: hasil tetap ada di memori.
  }
}

export function saveLocalAnalysis(analysis: Analysis): void {
  hydrate();
  store.set(analysis.id, analysis);
  persist();
}

export function getLocalAnalysis(id: string): Analysis | null {
  hydrate();
  return store.get(id) ?? null;
}

export function listLocalAnalyses(
  params: AnalysesHistoryParams = {},
): AnalysesHistoryResponse {
  hydrate();

  const normalizedSearch = params.search?.trim().toLowerCase() ?? "";
  const verdictFilter =
    params.verdict && params.verdict !== "all" ? params.verdict : null;
  const perPage = Math.max(1, params.perPage ?? 5);

  const filtered = Array.from(store.values())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .filter((item) => {
      if (verdictFilter && item.verdict !== verdictFilter) return false;
      if (!normalizedSearch) return true;

      const searchableText = [
        item.id,
        item.keyword ?? "",
        item.explanation ?? "",
        ...item.claims.map((claim) => claim.text),
        ...item.sources.map((source) => source.title),
      ]
        .join(" ")
        .toLowerCase();
      return searchableText.includes(normalizedSearch);
    });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(Math.max(1, params.page ?? 1), totalPages);
  const startIndex = (safePage - 1) * perPage;

  return {
    items: filtered.slice(startIndex, startIndex + perPage),
    meta: {
      page: safePage,
      per_page: perPage,
      total,
      total_pages: totalPages,
    },
  };
}
