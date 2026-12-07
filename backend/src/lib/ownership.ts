import { HttpError } from './http-error.js';

/**
 * Server-side ownership enforcement (Phase 01B, local-first scope).
 *
 * Authentication alone is not authorization: every user-specific resource
 * must be checked against the verified `req.userId` (Supabase Auth `sub`,
 * set only by `requireAuth` after signature verification). A client-supplied
 * id — profileId, userId, outfitId/requestId, imageId — is never proof of
 * ownership.
 *
 * Legacy ownerless rows: records created before auth was enforced carry a
 * NULL owner (the app was effectively single-user). They are NOT deleted and
 * NOT arbitrarily reassigned. Access checks below let an authenticated caller
 * use a legacy row (its id is an unguessable cuid/UUID and there is no
 * endpoint that lists other users' rows), while any row with a non-null
 * owner different from the caller is rejected. Authenticated writes claim
 * legacy rows for the caller (see the pre-existing `deleteOutfit` precedent
 * and `profileRepository.upsertByUserId`'s orphan-profile claim).
 *
 * Phase 01B applies this helper ONLY to the paths the local-first app still
 * calls at runtime (GET /outfits/:id/sketch/:tier, POST /outfit-chat).
 * Every other backend route that lacks ownership enforcement is flagged for
 * retirement with the Render backend, not repaired here — see the Phase 01B
 * coordinator report.
 */
export function isOwnedByOther(
  ownerId: string | null | undefined,
  callerId: string,
): boolean {
  return ownerId != null && ownerId !== callerId;
}

/**
 * Throws 403 FORBIDDEN when the resource belongs to a different user.
 * No-op for rows owned by the caller and for legacy ownerless rows
 * (ownerId null/undefined). Use for reads and mutations alike.
 */
export function assertNotOwnedByOther(
  ownerId: string | null | undefined,
  callerId: string,
): void {
  if (isOwnedByOther(ownerId, callerId)) {
    throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this resource.');
  }
}
