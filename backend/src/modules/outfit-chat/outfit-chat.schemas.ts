// R4-A: the answer schema now lives in
// domain/ai-prompts/outfit-chat.schemas.ts, shared between this backend and
// the on-device app (services/outfit-chat/local-first-outfit-chat-service.ts).
// This file is kept as a re-export shim so every existing backend import
// path (and every existing test) keeps working unchanged until R7 removes
// the backend.
export * from '@vesture/domain/ai-prompts/outfit-chat.schemas.js';
