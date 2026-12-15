import { z } from "zod";
import type {
  Analysis,
  CreateAnalysisResponse,
} from "@/features/analyses/types/analysis.types";

const analysisStatusSchema = z.enum([
  "queued",
  "processing",
  "completed",
  "failed",
]);

const verdictSchema = z.enum([
  "verified",
  "false",
  "misleading",
  "unverified",
  "insufficient_evidence",
]);

const analysisSourceSchema = z.object({
  id: z.string(),
  title: z.string(),
  publisher: z.string().nullish(),
  url: z.string(),
  published_at: z.string().nullish(),
  accessed_at: z.string().nullish(),
  relevance_note: z.string().nullish(),
});

const analysisClaimSchema = z.object({
  id: z.string(),
  text: z.string(),
  assessment: z.string().nullish(),
  explanation: z.string().nullish(),
});

export const createAnalysisResponseSchema: z.ZodType<CreateAnalysisResponse> =
  z.object({
    id: z.string().min(1),
    status: analysisStatusSchema,
  });

export const analysisResponseSchema: z.ZodType<Analysis> = z
  .object({
    id: z.string().min(1),
    status: analysisStatusSchema,
    progress_stage: z.string().nullish(),
    verdict: verdictSchema.nullish().catch(null),
    summary: z.string().nullish(),
    explanation: z.string().nullish(),
    keyword: z.string().nullish(),
    verdict_label: z.string().nullish(),
    supporting_evidence: z.array(z.string()).nullish(),
    contradicting_evidence: z.array(z.string()).nullish(),
    limitations_note: z.string().nullish(),
    image: z
      .object({
        preview_url: z.string().nullish(),
        mime_type: z.string().nullish(),
      })
      .nullish(),
    claims: z.array(analysisClaimSchema).default([]),
    sources: z.array(analysisSourceSchema).default([]),
    created_at: z.string(),
    completed_at: z.string().nullish(),
    error_code: z.string().nullish(),
    error_message: z.string().nullish(),
    retryable: z.boolean().nullish(),
  })
  .transform((val) => ({
    ...val,
    claims: val.claims ?? [],
    sources: val.sources ?? [],
  }));
