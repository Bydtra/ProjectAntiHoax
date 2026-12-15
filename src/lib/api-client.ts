import type { ApiErrorResponse } from "@/features/analyses/types/analysis.types";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 30_000;

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status: number,
    code = "REQUEST_FAILED",
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  /**
   * Tampilkan pesan `detail` dari server walau status >= 500 (tetap disaring dari
   * jejak stack/SQL). Dipakai untuk endpoint yang pesan error-nya memang ditujukan ke pengguna.
   */
  exposeServerDetail?: boolean;
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const asSeconds = Number(headerValue.trim());
  if (Number.isFinite(asSeconds) && asSeconds > 0) {
    return Math.ceil(asSeconds);
  }
  const asDate = Date.parse(headerValue);
  if (!Number.isNaN(asDate)) {
    const diffSeconds = Math.ceil((asDate - Date.now()) / 1000);
    return diffSeconds > 0 ? diffSeconds : undefined;
  }
  return undefined;
}

function getSafeStatusMessage(
  status: number,
  retryAfterSeconds?: number,
): string {
  switch (status) {
    case 401:
    case 403:
      return "Anda tidak memiliki izin untuk mengakses pemeriksaan ini.";
    case 404:
      return "Data pemeriksaan tidak ditemukan.";
    case 413:
      return "Ukuran gambar melebihi batas yang diizinkan server.";
    case 422:
      return "Berkas atau data yang dikirim tidak valid. Periksa kembali gambar Anda.";
    case 429:
      return retryAfterSeconds
        ? `Terlalu banyak permintaan. Coba lagi dalam ${retryAfterSeconds} detik.`
        : "Terlalu banyak permintaan dalam waktu singkat. Coba lagi beberapa saat lagi.";
    default:
      return status >= 500
        ? "Layanan sedang mengalami gangguan sementara. Silakan coba lagi beberapa saat."
        : "Permintaan tidak dapat diproses. Silakan coba lagi.";
  }
}

/**
 * Strips potentially unsafe/verbose backend details (e.g., stack traces or SQL snippets)
 * so raw server internals are never surfaced to users (PROJECT.md Section 12).
 */
function sanitizeApiMessage(
  candidate: unknown,
  fallback: string,
  status: number,
  allowServerError = false,
): string {
  if ((status >= 500 && !allowServerError) || typeof candidate !== "string") {
    return fallback;
  }
  const trimmed = candidate.trim();
  if (
    !trimmed ||
    trimmed.length > 260 ||
    /\b(SQLSTATE|Exception|Stack trace|vendor\/|at line \d+)\b/i.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

/** FastAPI mengirim `detail` berupa string, atau array objek `{ msg }` untuk error validasi (422). */
function extractDetailMessage(detail: unknown): string | undefined {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) =>
        item && typeof item === "object" && "msg" in item
          ? String((item as { msg: unknown }).msg)
          : null,
      )
      .filter((msg): msg is string => Boolean(msg));
    return messages.length > 0 ? messages.join("; ") : undefined;
  }
  return undefined;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ApiClientError(
      "Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.",
      0,
      "OFFLINE",
    );
  }

  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    exposeServerDetail = false,
    signal: externalSignal,
    ...init
  } = options;
  let url: string;
  if (/^https?:\/\//i.test(path)) {
    url = path;
  } else {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    url = normalizedPath.startsWith("/api")
      ? `${API_BASE}${normalizedPath}`
      : `${API_BASE}/api${normalizedPath}`;
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => {
    controller.abort("TIMEOUT");
  }, timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      globalThis.clearTimeout(timeoutId);
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "include",
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...init.headers,
      },
    });
  } catch (error) {
    if (
      controller.signal.aborted &&
      controller.signal.reason === "TIMEOUT"
    ) {
      throw new ApiClientError(
        "Waktu permintaan habis. Server membutuhkan waktu terlalu lama untuk merespons.",
        408,
        "REQUEST_TIMEOUT",
      );
    }

    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiClientError(
        "Permintaan dibatalkan.",
        0,
        "REQUEST_ABORTED",
      );
    }

    throw new ApiClientError(
      "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi.",
      0,
      "NETWORK_ERROR",
    );
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }

  if (!response.ok) {
    const retryAfterSeconds =
      response.status === 429
        ? parseRetryAfter(response.headers.get("Retry-After"))
        : undefined;
    let errorCode = `HTTP_${response.status}`;
    const fallbackMessage = getSafeStatusMessage(
      response.status,
      retryAfterSeconds,
    );
    let errorMessage = fallbackMessage;

    try {
      const data = (await response.json()) as Partial<ApiErrorResponse> & {
        message?: string;
        detail?: unknown;
      };
      if (data.error?.code) errorCode = data.error.code;
      const rawMsg =
        data.error?.message ?? data.message ?? extractDetailMessage(data.detail);
      errorMessage = sanitizeApiMessage(
        rawMsg,
        fallbackMessage,
        response.status,
        exposeServerDetail,
      );
    } catch {
      // Keep safe fallback message
    }

    throw new ApiClientError(
      errorMessage,
      response.status,
      errorCode,
      retryAfterSeconds,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiClientError(
      "Format respons dari server tidak dapat dibaca.",
      502,
      "INVALID_RESPONSE_JSON",
    );
  }
}
