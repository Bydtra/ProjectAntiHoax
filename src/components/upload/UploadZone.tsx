import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Loader2, Shield, UploadCloud } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileValidationMessage } from "@/components/upload/FileValidationMessage";
import { ImagePreview } from "@/components/upload/ImagePreview";
import type { CreateAnalysisInput } from "@/features/analyses/api/analyses.api";
import { useCreateAnalysis } from "@/features/analyses/hooks/useCreateAnalysis";
import {
  UPLOAD_CONSTRAINTS,
  validateUploadFile,
  type AcceptedImageMimeType,
} from "@/features/analyses/schemas/upload.schema";
import { ApiClientError } from "@/lib/api-client";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";

export type UploadPanelState =
  | "empty"
  | "dragging"
  | "validating"
  | "invalid"
  | "selected"
  | "uploading";

export interface UploadZoneProps {
  id?: string;
  headingId?: string;
  className?: string;
}

export function UploadZone({ id, headingId, className }: UploadZoneProps) {
  const inputId = useId();
  const textId = useId();
  const constraintsId = useId();
  const errorId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const navigate = useNavigate();

  const [panelState, setPanelState] = useState<UploadPanelState>("empty");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [detectedMime, setDetectedMime] = useState<
    AcceptedImageMimeType | undefined
  >(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [text, setText] = useState("");
  const createAnalysisMutation = useCreateAnalysis();

  const revokeCurrentPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeCurrentPreview();
    };
  }, [revokeCurrentPreview]);

  const resetFileInput = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRemove = useCallback(() => {
    revokeCurrentPreview();
    setSelectedFile(null);
    setPreviewUrl(null);
    setDetectedMime(undefined);
    setErrorMessage(null);
    setPanelState("empty");
    resetFileInput();
  }, [revokeCurrentPreview]);

  const processCandidateFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setPanelState("validating");

      const result = await validateUploadFile(file);

      if (!result.valid) {
        revokeCurrentPreview();
        setSelectedFile(null);
        setPreviewUrl(null);
        setDetectedMime(undefined);
        setErrorMessage(
          result.errorMessage ??
            "Berkas tidak valid. Silakan pilih gambar lain.",
        );
        setPanelState("invalid");
        resetFileInput();
        return;
      }

      revokeCurrentPreview();
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;

      setSelectedFile(file);
      setPreviewUrl(nextUrl);
      setDetectedMime(result.detectedMimeType);
      setErrorMessage(null);
      setPanelState("selected");
    },
    [revokeCurrentPreview],
  );

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    if (files.length > 1) {
      setErrorMessage(
        "Unggah satu gambar terlebih dahulu untuk setiap pemeriksaan.",
      );
    }

    const firstFile = files[0];
    if (firstFile) {
      void processCandidateFile(firstFile);
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (panelState === "uploading") return;

    dragCounterRef.current += 1;
    if (panelState !== "dragging") {
      setPanelState("dragging");
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect =
        panelState === "uploading" ? "none" : "copy";
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);

    if (dragCounterRef.current === 0 && panelState === "dragging") {
      setPanelState(
        selectedFile ? "selected" : errorMessage ? "invalid" : "empty",
      );
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = 0;

    if (panelState === "uploading") return;

    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) {
      setPanelState(selectedFile ? "selected" : "empty");
      return;
    }

    handleFileChange(files);
  };

  const handlePaste = (event: ClipboardEvent<HTMLFormElement>) => {
    if (panelState === "uploading") return;
    const files = event.clipboardData?.files;
    if (files && files.length > 0) {
      event.preventDefault();
      handleFileChange(files);
    }
  };

  const openFilePicker = () => {
    if (panelState === "uploading") return;
    fileInputRef.current?.click();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (panelState === "uploading") return;

    const trimmedText = text.trim();
    if (!selectedFile && !trimmedText) {
      setErrorMessage(
        "Tulis teks berita atau pilih gambar terlebih dahulu sebelum memulai pemeriksaan.",
      );
      setPanelState("invalid");
      fileInputRef.current?.focus();
      return;
    }

    setErrorMessage(null);
    setPanelState("uploading");

    // Hanya sertakan field yang terisi (teks kosong / tanpa file tidak dikirim).
    const payload: CreateAnalysisInput = {
      ...(selectedFile ? { image: selectedFile } : {}),
      ...(trimmedText ? { text: trimmedText } : {}),
      language: "id",
    };

    try {
      const response = await createAnalysisMutation.mutateAsync(payload);
      navigate(`/analysis/${response.id}`);
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Gagal mengirim data untuk pemeriksaan. Silakan coba lagi.";
      setErrorMessage(message);
      setPanelState(selectedFile ? "selected" : "empty");
    }
  };

  const isUploading = panelState === "uploading";
  const isValidating = panelState === "validating";
  const isDragging = panelState === "dragging";
  const isInvalid = panelState === "invalid";
  const hasPreview = Boolean(selectedFile && previewUrl);

  const describedByIds = [constraintsId, errorMessage ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <form
      id={id}
      method="post"
      encType="multipart/form-data"
      aria-labelledby={headingId}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      onPaste={handlePaste}
      className={cn(
        "rounded-2xl border border-border bg-surface p-5 shadow-card sm:p-7",
        className,
      )}
    >
      <input
        ref={fileInputRef}
        id={inputId}
        name="gambar"
        type="file"
        accept={UPLOAD_CONSTRAINTS.acceptAttribute}
        disabled={isUploading}
        aria-invalid={isInvalid ? "true" : undefined}
        aria-describedby={describedByIds}
        onChange={(event) => handleFileChange(event.target.files)}
        className="peer sr-only"
      />

      <div className="space-y-5 peer-focus-visible:[&_label[data-file-trigger='true']]:outline-2 peer-focus-visible:[&_label[data-file-trigger='true']]:outline-offset-2 peer-focus-visible:[&_label[data-file-trigger='true']]:outline-ring">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Unggah screenshot atau foto informasi
            </p>
            <p id={constraintsId} className="text-xs text-muted-foreground">
              Format: {UPLOAD_CONSTRAINTS.acceptedExtensionsLabel} &middot;
              Maksimal {UPLOAD_CONSTRAINTS.maxFileSizeLabel} &middot; 1 gambar
              per pemeriksaan
            </p>
          </div>
          {env.useMockApi && (
            <Badge variant="info" className="text-[11px]">
              Mode simulasi (mock API)
            </Badge>
          )}
        </div>

        {/* Teks berita (field `teks`, opsional) */}
        <div className="space-y-2">
          <label
            htmlFor={textId}
            className="text-sm font-semibold text-foreground"
          >
            Teks berita atau pesan{" "}
            <span className="font-normal text-muted-foreground">
              (opsional jika Anda mengunggah gambar)
            </span>
          </label>
          <textarea
            id={textId}
            name="teks"
            rows={4}
            maxLength={5000}
            value={text}
            disabled={isUploading}
            onChange={(event) => setText(event.target.value)}
            placeholder="Tempel teks berita, pesan berantai, atau klaim yang ingin diperiksa..."
            className={cn(
              "flex min-h-24 w-full resize-y rounded-md border border-input bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground shadow-xs transition-colors",
              "placeholder:text-muted",
              "hover:border-border-strong",
              "focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              "disabled:cursor-not-allowed disabled:bg-muted-surface disabled:opacity-60",
            )}
          />
        </div>

        {/* Dropzone or Preview */}
        {!hasPreview ? (
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              "relative rounded-xl border-2 border-dashed px-5 py-10 text-center transition-colors sm:px-8 sm:py-12",
              isDragging && "border-primary bg-primary-soft/65",
              isInvalid && !isDragging && "border-danger/60 bg-danger-soft/35",
              !isDragging &&
                !isInvalid &&
                "border-border-strong/80 bg-background/55 hover:border-primary/60 hover:bg-primary-soft/25",
            )}
          >
            <div className="mx-auto flex max-w-md flex-col items-center gap-3">
              <span
                className={cn(
                  "grid size-12 place-items-center rounded-xl border transition-colors",
                  isDragging
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface text-primary shadow-soft",
                )}
              >
                {isValidating ? (
                  <Loader2
                    className="size-5 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <UploadCloud className="size-5" aria-hidden="true" />
                )}
              </span>

              <div className="space-y-1">
                <p className="font-editorial text-xl font-normal text-foreground sm:text-2xl">
                  {isDragging
                    ? "Lepaskan gambar di sini"
                    : isValidating
                      ? "Memeriksa berkas gambar..."
                      : "Seret screenshot ke sini, atau pilih dari perangkat"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Anda juga bisa menempel gambar langsung dengan{" "}
                  <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    Ctrl+V
                  </kbd>{" "}
                  saat panel ini aktif.
                </p>
              </div>

              <div className="pt-2">
                <label
                  htmlFor={inputId}
                  data-file-trigger="true"
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-border-strong bg-surface px-5 py-2.5 text-sm font-medium text-foreground shadow-soft transition-colors hover:border-primary/50 hover:bg-primary-soft/40",
                    (isUploading || isValidating) &&
                      "pointer-events-none opacity-60",
                  )}
                >
                  Pilih gambar dari perangkat
                </label>
              </div>
            </div>
          </div>
        ) : (
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              "rounded-xl transition-all",
              isDragging && "ring-2 ring-primary ring-offset-2",
            )}
          >
            <ImagePreview
              file={selectedFile!}
              previewUrl={previewUrl!}
              detectedMimeType={detectedMime}
              disabled={isUploading}
              onReplace={openFilePicker}
              onRemove={handleRemove}
            />
          </div>
        )}

        {/* Validation, status, and upload messages */}
        {isValidating && (
          <FileValidationMessage
            tone="loading"
            message="Memvalidasi format dan ukuran gambar..."
          />
        )}

        {isUploading && (
          <FileValidationMessage
            tone="loading"
            message={
              env.useMockApi
                ? "Mengunggah gambar dan memulai pemeriksaan..."
                : "Sedang memeriksa klaim dan menelusuri sumber referensi..."
            }
            detail={
              env.useMockApi
                ? "Mohon tunggu sebentar, Anda akan diarahkan ke halaman status pemeriksaan."
                : "Proses ini dapat memakan waktu hingga satu atau dua menit. Mohon jangan menutup halaman ini."
            }
          />
        )}

        {errorMessage && !isUploading && (
          <FileValidationMessage
            id={errorId}
            tone="error"
            message={errorMessage}
          />
        )}

        {/* Action Bar */}
        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
            <Shield
              className="mt-0.5 size-3.5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>
              Berkas hanya dikirim setelah Anda menekan tombol di samping.
              Jangan unggah data pribadi sensitif.
            </span>
          </p>

          <Button
            type="submit"
            size="lg"
            disabled={isUploading || isValidating}
            className="w-full sm:w-auto"
          >
            {isUploading ? (
              <>
                <Loader2
                  className="size-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
                Sedang memeriksa...
              </>
            ) : (
              <>
                Periksa informasi
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
