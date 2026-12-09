// Wardrobe audit vision call (Item 2 P1) — one structured vision call per
// item, filling ONLY the five audit fields. Follows the AI-autofill
// precedent (lib/closet-ai/closet-ai-service.ts's analyzeClosetItemLocally):
// same local-image-to-data-URL path, same openAiClient.createStructuredResponse
// shape, same gpt-4o-mini text/vision model — only the instructions, JSON
// schema and feature tag differ. The response is validated against
// auditResponseSchema, then sanitized by domain/closet/closet-audit.ts
// before anything is stored; the service itself never writes the DB.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { auditResponseSchema } from '@/domain/closet/closet-analyze-match.schemas';
import {
  AUDIT_INSTRUCTIONS,
  AUDIT_PROMPT_VERSION,
  buildAuditJsonSchema,
  buildAuditUserContent,
} from '@/domain/closet/closet-prompt-builders';
import { localImageToDataUrl } from './closet-ai-service';

export { AUDIT_PROMPT_VERSION };

export type AuditAnalysisInput = {
  /** A local file:// URI of the item's saved photo. Null/undefined means the item has no photo — returns null (caller records 'skipped'). */
  imageUri?: string | null;
  title: string;
  category: string;
  subcategory?: string | null;
};

export type AuditAnalysisResult = {
  length: string | null;
  structuredSubtype: string | null;
  layeringRole: string | null;
  closure: string | null;
  collar: string | null;
  confidence: number;
};

/** One vision call for one item. Returns null when the item has no readable photo — the runner records that as 'skipped', not a failure. */
export async function analyzeClosetItemForAudit(
  input: AuditAnalysisInput,
  onUsage?: OnUsage,
): Promise<AuditAnalysisResult | null> {
  const resolvedDataUrl = input.imageUri ? localImageToDataUrl(input.imageUri) : null;
  if (!resolvedDataUrl) return null;

  const response = await openAiClient.createStructuredResponse({
    schema: auditResponseSchema,
    jsonSchema: buildAuditJsonSchema(),
    instructions: AUDIT_INSTRUCTIONS,
    userContent: buildAuditUserContent(
      { title: input.title, category: input.category, subcategory: input.subcategory },
      resolvedDataUrl,
    ),
    feature: 'closet-audit',
    onUsage,
  });

  return {
    length: response.length ?? null,
    structuredSubtype: response.structuredSubtype ?? null,
    layeringRole: response.layeringRole ?? null,
    closure: response.closure ?? null,
    collar: response.collar ?? null,
    confidence: response.confidence,
  };
}
