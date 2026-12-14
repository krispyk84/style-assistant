// ── Look image provenance — lightweight text metadata (#57, #27) ───────────
//
// Project Swiss Package 04 (4.2). The Round 6 direction: "preserve both
// image types; add lightweight provenance metadata … not a large badge."
// Provenance is therefore ONE short text segment in a tile's existing
// metadata line — never a badge, overlay, colour signal or new chrome on
// the image, and never a change to the image itself.
//
// What the data can truthfully say: every Looks/Home outfit tile's image is
// `recommendation.sketchImageUrl` (or a closet outfit's `sketchImageUrl`),
// which only the generation pipelines ever write — no Looks or Home data
// type carries a photograph of the user as tile imagery, and the outfit
// selfie review is never persisted into Looks. So a generated image is
// labelled for what it is ("Generated look"), however realistic its
// rendering (a headshot identity reference makes newer looks resemble the
// user). A label is derived from the record's source, never guessed from
// the picture or its URL. A tile whose image is missing keeps the existing
// "Sketch unavailable" fallback (#58, Preserve) — the panel says that, so
// the metadata line does not repeat it.

export type LookProvenance = 'generated-look' | 'closet-look';

const LABELS: Record<LookProvenance, string> = {
  'generated-look': 'Generated look',
  // A closet-built look's image is also generated; what distinguishes it
  // is that every piece is a real owned item. Wording kept from the
  // existing "from your closet" segment, now sentence-cased as a lead.
  'closet-look': 'From your closet',
};

export function lookProvenanceLabel(provenance: LookProvenance): string {
  return LABELS[provenance];
}

/** Joins metadata segments with the house " · " separator, dropping empties. */
export function joinMetadata(segments: readonly (string | null | undefined | false)[]): string {
  return segments.filter((segment): segment is string => Boolean(segment)).join(' · ');
}
