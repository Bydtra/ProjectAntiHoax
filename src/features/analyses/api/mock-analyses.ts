import type {
  AnalysesHistoryParams,
  AnalysesHistoryResponse,
  Analysis,
  CreateAnalysisResponse,
} from "@/features/analyses/types/analysis.types";

/**
 * TEMPORARY MOCK API (Phase 2–4 development only).
 * Stores analyses strictly in memory for the current tab session.
 * Never persists uploaded screenshots to localStorage (PROJECT.md Section 14).
 */
interface MockEntry {
  record: Analysis;
  /** Timestamp (ms) for simulated lifecycle progression of newly uploaded items */
  startedAtMs?: number;
}

const mockStore = new Map<string, MockEntry>();

const SEED_ANALYSES: Analysis[] = [
  {
    id: "demo-misleading",
    status: "completed",
    verdict: "misleading",
    summary:
      "Tangkapan layar menggunakan potongan judul berita lama yang dipisahkan dari konteks waktu dan cakupan kebijakannya.",
    explanation:
      "Program bantuan yang disebutkan dalam tangkapan layar memang pernah diumumkan, namun berlaku secara terbatas pada periode sebelumnya dan tidak mencantumkan tautan pendaftaran melalui pesan berantai. Narasi yang menyertai gambar mengubah konteks seolah program dibuka kembali untuk umum hari ini.",
    supporting_evidence: [
      "Nama program dan besaran nominal sesuai dengan rilis resmi tahun 2024.",
    ],
    contradicting_evidence: [
      "Kementerian terkait mengonfirmasi tidak ada pendaftaran melalui tautan pihak ketiga pada periode saat ini.",
      "Tanggal pada artikel asli telah dipotong dari tangkapan layar yang beredar.",
    ],
    claims: [
      {
        id: "claim-m1",
        text: "Bantuan langsung sebesar Rp1,5 juta dibuka kembali minggu ini melalui tautan formulir daring untuk semua pemilik KTP.",
        assessment: "Konteks tidak sesuai",
        explanation:
          "Judul asli merujuk pada penyaluran terbatas bagi penerima terdata pada tahun sebelumnya, bukan pendaftaran terbuka.",
      },
      {
        id: "claim-m2",
        text: "Pendaftaran dilakukan dengan mengisi nomor rekening pada tautan yang dibagikan di grup pesan.",
        assessment: "Tidak didukung sumber resmi",
        explanation:
          "Penyaluran resmi menggunakan basis data terpadu dan tidak meminta data rekening lewat tautan tidak resmi.",
      },
    ],
    sources: [
      {
        id: "src-m1",
        title: "Klarifikasi Informasi Pendaftaran Bantuan Sosial Melalui Tautan Pesan Berantai",
        publisher: "Kominfo / Cek Fakta Resmi",
        url: "https://www.komdigi.go.id/",
        published_at: "2026-11-18",
        relevance_note:
          "Menjelaskan bahwa tautan pendaftaran yang beredar bukan milik instansi resmi.",
      },
      {
        id: "src-m2",
        title: "Arsip Rilis Penyaluran Bantuan Tahun Sebelumnya dan Mekanisme Verifikasi",
        publisher: "Portal Berita Nasional",
        url: "https://www.antaranews.com/",
        published_at: "2025-03-10",
        relevance_note:
          "Menunjukkan sumber asli potongan judul yang digunakan dalam tangkapan layar.",
      },
    ],
    created_at: "2026-12-07T08:15:00Z",
    completed_at: "2026-12-07T08:15:24Z",
  },
  {
    id: "demo-verified",
    status: "completed",
    verdict: "verified",
    summary:
      "Informasi jadwal penyesuaian tarif transportasi umum pada gambar sesuai dengan pengumuman resmi operator.",
    explanation:
      "Tanggal pemberlakuan, besaran tarif, dan rute yang tercantum pada tangkapan layar cocok dengan siaran pers resmi operator serta liputan beberapa media arus utama yang merujuk pernyataan direksi.",
    supporting_evidence: [
      "Angka tarif dan tanggal efektif identik dengan pengumuman di laman resmi operator.",
      "Tercatat dalam laporan dua media nasional yang mengutip keterangan resmi.",
    ],
    claims: [
      {
        id: "claim-v1",
        text: "Penyesuaian jam operasional akhir pekan dimulai pukul 05.00 hingga 23.00 WIB mulai 1 Desember.",
        assessment: "Sesuai sumber resmi",
        explanation:
          "Jadwal tersebut tercantum secara eksplisit pada pengumuman resmi operator.",
      },
    ],
    sources: [
      {
        id: "src-v1",
        title: "Pengumuman Penyesuaian Jam Operasional Layanan Akhir Pekan",
        publisher: "Situs Resmi Operator",
        url: "https://www.jakarta.go.id/",
        published_at: "2026-11-28",
        relevance_note:
          "Memuat jadwal operasional lengkap beserta tanggal pemberlakuan.",
      },
    ],
    created_at: "2026-12-06T14:20:00Z",
    completed_at: "2026-12-06T14:20:19Z",
  },
  {
    id: "demo-false",
    status: "completed",
    verdict: "false",
    summary:
      "Klaim penutupan seluruh layanan perbankan nasional selama tiga hari telah dibantah secara resmi.",
    explanation:
      "Otoritas perbankan dan bank sentral menyatakan operasional transaksi berjalan normal sesuai jadwal kerja. Tangkapan layar tersebut menggunakan template surat edaran tiruan dengan nomor surat yang tidak terdaftar.",
    contradicting_evidence: [
      "Bantahan resmi dari otoritas perbankan menyatakan operasional tetap berjalan normal.",
      "Format kop surat dan nomor dokumen tidak sesuai standar arsip instansi terkait.",
    ],
    claims: [
      {
        id: "claim-f1",
        text: "Seluruh ATM dan layanan transfer antarbank akan dimatikan serentak selama 72 jam.",
        assessment: "Tidak benar",
        explanation:
          "Tidak ada jadwal penghentian layanan nasional selama 72 jam; otoritas menyatakan informasi tersebut hoaks.",
      },
    ],
    sources: [
      {
        id: "src-f1",
        title: "Siaran Pers: Layanan Sistem Pembayaran Nasional Berjalan Normal",
        publisher: "Bank Indonesia",
        url: "https://www.bi.go.id/",
        published_at: "2026-12-05",
        relevance_note:
          "Membantah klaim penutupan layanan ATM dan transfer nasional.",
      },
    ],
    created_at: "2026-12-05T09:40:00Z",
    completed_at: "2026-12-05T09:40:28Z",
  },
  {
    id: "demo-unverified",
    status: "completed",
    verdict: "unverified",
    summary:
      "Klaim mengenai kejadian lokal pada tangkapan layar belum dapat dikonfirmasi dari sumber publik yang kredibel.",
    explanation:
      "Pencarian referensi tidak menemukan pernyataan resmi dari instansi setempat maupun laporan media independen yang mengonfirmasi atau membantah klaim tersebut. Diperlukan verifikasi langsung ke pihak berwenang terkait.",
    claims: [
      {
        id: "claim-u1",
        text: "Pesan internal menyebut perubahan jadwal kegiatan warga di kelurahan setempat mulai besok pagi.",
        assessment: "Belum dapat dikonfirmasi",
        explanation:
          "Informasi bersifat sangat lokal dan belum tersedia pada saluran publik yang dapat diperiksa.",
      },
    ],
    sources: [],
    created_at: "2026-12-04T17:05:00Z",
    completed_at: "2026-12-04T17:05:31Z",
  },
  {
    id: "demo-insufficient",
    status: "completed",
    verdict: "insufficient_evidence",
    summary:
      "Teks pada gambar terpotong dan resolusi terlalu rendah sehingga klaim utuh tidak dapat diverifikasi secara memadai.",
    explanation:
      "Sebagian besar tanggal, nama narasumber, dan isi kalimat utama tidak terbaca jelas pada gambar yang diunggah. Unggah ulang tangkapan layar yang lebih utuh agar referensi yang lebih tepat dapat ditelusuri.",
    claims: [
      {
        id: "claim-i1",
        text: "Potongan kalimat menyinggung perubahan aturan biaya administrasi tanpa menyebut lembaga atau tanggal.",
        assessment: "Bukti belum cukup",
        explanation:
          "Tanpa identitas lembaga dan konteks kalimat lengkap, klaim tidak dapat dicocokkan dengan dokumen resmi.",
      },
    ],
    sources: [],
    created_at: "2026-12-03T11:12:00Z",
    completed_at: "2026-12-03T11:12:22Z",
  },
  {
    id: "demo-failed",
    status: "failed",
    error_code: "OCR_UNREADABLE",
    error_message:
      "Sistem tidak dapat mengekstrak teks yang cukup jelas dari gambar ini. Pastikan gambar tidak buram dan coba unggah ulang.",
    retryable: true,
    claims: [],
    sources: [],
    created_at: "2026-12-02T16:30:00Z",
    completed_at: null,
  },
];

for (const seed of SEED_ANALYSES) {
  mockStore.set(seed.id, { record: seed });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function generateMockId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `mock_${Date.now().toString(36)}_${randomPart}`;
}

export async function createMockAnalysis(
  file?: File,
): Promise<CreateAnalysisResponse> {
  await wait(650);

  const id = generateMockId();
  const createdAt = new Date().toISOString();
  const previewUrl = file ? URL.createObjectURL(file) : null;

  const record: Analysis = {
    id,
    status: "queued",
    progress_stage: "Menunggu giliran di antrean pemeriksaan",
    verdict: null,
    summary: null,
    explanation: null,
    image: file
      ? {
          preview_url: previewUrl,
          mime_type: file.type || "image/png",
        }
      : null,
    claims: [],
    sources: [],
    created_at: createdAt,
    completed_at: null,
  };

  mockStore.set(id, {
    record,
    startedAtMs: Date.now(),
  });

  return {
    id,
    status: "queued",
  };
}

function evolveMockEntry(entry: MockEntry): Analysis {
  if (!entry.startedAtMs || entry.record.status === "completed" || entry.record.status === "failed") {
    return entry.record;
  }

  const elapsedMs = Date.now() - entry.startedAtMs;

  if (elapsedMs < 1500) {
    return {
      ...entry.record,
      status: "queued",
      progress_stage: "Menunggu giliran di antrean pemeriksaan",
    };
  }

  if (elapsedMs < 3200) {
    return {
      ...entry.record,
      status: "processing",
      progress_stage: "Mengekstrak teks dan mengidentifikasi klaim",
    };
  }

  if (elapsedMs < 4800) {
    return {
      ...entry.record,
      status: "processing",
      progress_stage: "Menelusuri dan membandingkan sumber referensi",
    };
  }

  // Transition to completed simulated result
  const completedRecord: Analysis = {
    ...entry.record,
    status: "completed",
    progress_stage: null,
    verdict: "misleading",
    summary:
      "Hasil simulasi (mock API): klaim pada gambar memerlukan konteks tambahan karena narasi tidak mencerminkan isi sumber secara utuh.",
    explanation:
      "Ini adalah contoh hasil pemeriksaan sementara dari mode simulasi frontend sebelum backend Laravel terhubung. Struktur verdict, klaim, bukti pendukung/bertentangan, dan daftar sumber mengikuti kontrak API di PROJECT.md.",
    supporting_evidence: [
      "Beberapa istilah kunci pada gambar memang muncul dalam pemberitaan publik.",
    ],
    contradicting_evidence: [
      "Kesimpulan yang ditarik dalam narasi gambar menghilangkan syarat dan periode berlaku dari sumber asli.",
    ],
    claims: [
      {
        id: `${entry.record.id}_claim_1`,
        text: "Klaim utama yang diekstrak dari tangkapan layar yang Anda unggah (contoh data simulasi).",
        assessment: "Perlu konteks tambahan",
        explanation:
          "Pada integrasi backend nanti, teks ini akan berasal langsung dari hasil OCR dan identifikasi klaim server.",
      },
    ],
    sources: [
      {
        id: `${entry.record.id}_src_1`,
        title: "Panduan Verifikasi Informasi dan Cek Fakta Publik",
        publisher: "Portal Cek Fakta (Contoh Mock)",
        url: "https://cekfakta.com/",
        published_at: "2026-11-20",
        relevance_note:
          "Contoh tautan referensi eksternal yang dibuka aman di tab baru.",
      },
      {
        id: `${entry.record.id}_src_2`,
        title: "Rilis Klarifikasi Resmi Terkait Informasi Beredar",
        publisher: "Kementerian Komunikasi dan Digital (Contoh Mock)",
        url: "https://www.komdigi.go.id/",
        published_at: "2026-11-15",
        relevance_note:
          "Menunjukkan konteks kebijakan resmi dibandingkan narasi ringkas di media sosial.",
      },
    ],
    completed_at: new Date().toISOString(),
  };

  entry.record = completedRecord;
  return completedRecord;
}

export async function getMockAnalysis(id: string): Promise<Analysis | null> {
  await wait(250);
  const entry = mockStore.get(id);
  if (!entry) return null;
  return evolveMockEntry(entry);
}

export async function listMockAnalyses(
  params: AnalysesHistoryParams = {},
): Promise<AnalysesHistoryResponse> {
  await wait(260);

  const normalizedSearch = params.search?.trim().toLowerCase() ?? "";
  const verdictFilter = params.verdict && params.verdict !== "all" ? params.verdict : null;
  const perPage = Math.max(1, params.perPage ?? 5);

  const allItems = Array.from(mockStore.values())
    .map((entry) => evolveMockEntry(entry))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const filtered = allItems.filter((item) => {
    if (verdictFilter) {
      if (item.status !== "completed" || item.verdict !== verdictFilter) {
        return false;
      }
    }

    if (normalizedSearch) {
      const searchableText = [
        item.id,
        item.summary ?? "",
        item.explanation ?? "",
        ...item.claims.map((claim) => claim.text),
        ...item.sources.map((source) => `${source.title} ${source.publisher ?? ""}`),
      ]
        .join(" ")
        .toLowerCase();

      if (!searchableText.includes(normalizedSearch)) {
        return false;
      }
    }

    return true;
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
