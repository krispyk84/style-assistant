import type { ApiResponse, GenerateOutfitsRequest, GenerateOutfitsResponse, GetOutfitSketchResponse, OutfitHistoryResponse } from '@/types/api';

export type OutfitsService = {
  generateOutfits: (request: GenerateOutfitsRequest, options?: { signal?: AbortSignal }) => Promise<ApiResponse<GenerateOutfitsResponse>>;
  regenerateTier: (
    requestId: string,
    tier: GenerateOutfitsRequest['selectedTiers'][number]
  ) => Promise<ApiResponse<GenerateOutfitsResponse>>;
  getOutfitHistory: (params?: { page?: number; limit?: number }) => Promise<ApiResponse<OutfitHistoryResponse>>;
  deleteOutfitFromHistory: (requestId: string) => Promise<ApiResponse<{ deleted: boolean }>>;
  getOutfitResult: (requestId: string) => Promise<ApiResponse<GenerateOutfitsResponse>>;
  /** "Ask a Stylist" flow — infers a formality tier from a freeform brief before generation. */
  inferStylistTier: (stylistBrief: string) => Promise<ApiResponse<{ tier: GenerateOutfitsRequest['selectedTiers'][number] }>>;
  /**
   * P1 decoupling (local-first only, optional so the backend fallback and
   * mock services — which have no jobId poll endpoint — are untouched):
   * resolves one tier illustration by its sketchJobId from the shared
   * sketch-job registry. This is the polling entry point the results
   * screens use for pending illustrations (the existing 4s poll), mirroring
   * the closet path's getItemSketch.
   */
  getOutfitSketch?: (jobId: string) => Promise<ApiResponse<GetOutfitSketchResponse>>;
  /**
   * P1 decoupling (local-first only): re-runs ONLY the illustration for
   * one failed/cancelled tier — no new styling request, no new vision
   * call (cached anchor description / subject brief / headshot are
   * reused). Returns the (reused) jobId with its pending status; poll
   * getOutfitSketch for the result.
   */
  retryOutfitSketch?: (
    requestId: string,
    tier: GenerateOutfitsRequest['selectedTiers'][number],
  ) => Promise<ApiResponse<{ jobId: string; sketchStatus: 'pending' | 'ready' | 'failed' }>>;
  /**
   * P1 decoupling (local-first only): aborts outstanding tier sketches
   * for a request and marks their jobs Cancelled. Completed
   * illustrations and recommendations persist untouched.
   */
  cancelOutfitSketches?: (requestId: string) => Promise<ApiResponse<{ cancelledJobIds: string[] }>>;
};
