import type {
  AnalyzeClosetItemRequest,
  AnalyzeClosetItemResponse,
  ClassifyItemKindRequest,
  ClassifyItemKindResponse,
  ClosetAnalyseResponse,
  ClosetMatchRequest,
  ClosetMatchResponse,
  GenerateClosetOutfitsRequest,
  GenerateClosetOutfitsResponse,
  GenerateClosetOutfitVariationsRequest,
  GenerateClosetSketchRequest,
  GenerateClosetSketchResponse,
  GetClosetItemsResponse,
  GetClosetSketchResponse,
  HelpMePickRequest,
  HelpMePickResponse,
  ImportProductFromUrlRequest,
  ImportProductFromUrlResponse,
  SaveClosetItemRequest,
  SetClosetOutfitFeedbackRequest,
  SetClosetOutfitFeedbackResponse,
  UpdateClosetItemRequest,
  UpdateClosetOutfitAccessoriesRequest,
  UpdateClosetOutfitAccessoriesResponse,
} from '@/types/api';
import type { ApiResponse } from '@/types/api';
import type { ClosetItem } from '@/types/closet';

export type ClosetService = {
  analyzeItem: (request: AnalyzeClosetItemRequest) => Promise<ApiResponse<AnalyzeClosetItemResponse>>;
  /** Best-effort garment-vs-fragrance classification for the Add Closet Item flow — never blocks saving, only offers a mode switch. */
  classifyItemKind: (request: ClassifyItemKindRequest) => Promise<ApiResponse<ClassifyItemKindResponse>>;
  saveItem: (request: SaveClosetItemRequest) => Promise<ApiResponse<ClosetItem>>;
  /** Combines two existing closet items (e.g. a blazer + trousers) into a new, independent item (e.g. a suit) — the two source items are left untouched. */
  createPairedItem: (itemIds: [string, string]) => Promise<ApiResponse<ClosetItem>>;
  getItems: () => Promise<ApiResponse<GetClosetItemsResponse>>;
  getItem: (id: string) => Promise<ApiResponse<ClosetItem>>;
  updateItem: (request: UpdateClosetItemRequest) => Promise<ApiResponse<ClosetItem>>;
  deleteItem: (id: string) => Promise<ApiResponse<{ deleted: boolean }>>;
  generateItemSketch: (request: GenerateClosetSketchRequest) => Promise<ApiResponse<GenerateClosetSketchResponse>>;
  getItemSketch: (jobId: string) => Promise<ApiResponse<GetClosetSketchResponse>>;
  matchItems: (request: ClosetMatchRequest) => Promise<ApiResponse<ClosetMatchResponse>>;
  helpMePick: (request: HelpMePickRequest) => Promise<ApiResponse<HelpMePickResponse>>;
  generateOutfits: (request: GenerateClosetOutfitsRequest) => Promise<ApiResponse<GenerateClosetOutfitsResponse>>;
  generateOutfitVariations: (request: GenerateClosetOutfitVariationsRequest) => Promise<ApiResponse<GenerateClosetOutfitsResponse>>;
  updateOutfitAccessories: (request: UpdateClosetOutfitAccessoriesRequest) => Promise<ApiResponse<UpdateClosetOutfitAccessoriesResponse>>;
  setOutfitFeedback: (request: SetClosetOutfitFeedbackRequest) => Promise<ApiResponse<SetClosetOutfitFeedbackResponse>>;
  recordAnchorUsed: (id: string) => Promise<ApiResponse<{ recorded: boolean }>>;
  recordMatchUsed: (id: string) => Promise<ApiResponse<{ recorded: boolean }>>;
  /**
   * Wardrobe intelligence (WP1b): deterministic score + cached AI
   * interpretation, computed on-device. Opening the screen never
   * auto-generates a paid request — pass forceRefresh: true only from an
   * explicit refresh, which re-runs the single AI interpretation call.
   */
  analyseCloset: (options?: { forceRefresh?: boolean }) => Promise<ApiResponse<ClosetAnalyseResponse>>;
  /** New, on-device-only capability (no backend equivalent ever existed): paste a retailer product-page URL to auto-fill a closet item's fields and photo. Optional -- only the local-first implementation provides it; api-/mock-closet-service.ts leave it undefined. */
  importProductFromUrl?: (request: ImportProductFromUrlRequest) => Promise<ApiResponse<ImportProductFromUrlResponse>>;
};
