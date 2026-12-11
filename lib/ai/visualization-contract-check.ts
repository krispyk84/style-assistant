// Warn-and-continue guard for the visualization contract (R4-W).
//
// The three outfit sketch services (tier, closet-outfit, trip-day) and the
// thin closet-item/pair adapter all run their validators through here:
// the request is checked immediately after the prompt is built and before
// the image call, any violation is logged as a console.warn, and
// generation proceeds regardless. A validator false positive must never
// fail a user's sketch — warn-and-continue, matching the D11 console.warn
// precedent in lib/ai/openai-client.ts (a silently dropped reference logs
// but does not fail the call). Escalate to a hard gate only after a soak
// period with zero violations in the wild.

import {
  validateGarmentReferenceConsistency,
  validateSketchPromptText,
  validateVisualizationRequest,
  type GarmentReferenceConsistencyInput,
  type VisualizationRequest,
} from '@/domain/ai-prompts/visualization-contract';

/** Logs each violation as a console.warn and returns normally. */
export function warnOnVisualizationViolations(
  violations: string[],
  logContext: Record<string, unknown>,
): void {
  for (const violation of violations) {
    console.warn(
      '[visualization-contract] sketch request violates the visualization contract — proceeding anyway',
      { ...logContext, violation },
    );
  }
}

/**
 * Runs both contract validators over a built outfit sketch request
 * (request shape + prompt text) and warns on any violation, then returns
 * normally so generation proceeds. Call immediately after the prompt is
 * built and before the image call.
 */
export function checkVisualizationRequest(
  request: VisualizationRequest,
  prompt: string,
  logContext: Record<string, unknown>,
): void {
  warnOnVisualizationViolations(
    [
      ...validateVisualizationRequest(request),
      ...validateSketchPromptText(prompt, request.identity.hasIdentityReference),
    ],
    logContext,
  );
}

/**
 * Thin-adapter check for a closet-item sketch with a garment reference
 * image attached — a pair sketch's two pieces, or a single-item sketch's
 * own uploaded photo (footwear, F7): the prompt-text check plus the
 * garment-reference flag↔attachment consistency check. The full
 * VisualizationRequest shape does not apply here (isolated product shot,
 * no subject exists), so only these two checks run — same warn-and-continue
 * behaviour as checkVisualizationRequest above.
 */
export function checkClosetItemSketchReference(
  prompt: string,
  garmentRefs: GarmentReferenceConsistencyInput,
  logContext: Record<string, unknown>,
): void {
  warnOnVisualizationViolations(
    [
      ...validateSketchPromptText(prompt, false),
      ...validateGarmentReferenceConsistency(garmentRefs),
    ],
    logContext,
  );
}
