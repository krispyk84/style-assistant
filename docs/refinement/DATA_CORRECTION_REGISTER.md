# Data Correction Register — DRY RUN ONLY

> **No data has been changed.** Package 00 did not read, write or migrate any live or on-device record.
> Every item below is a **proposal**. **Each item needs its own explicit approval from Karim** before any
> operation runs, and then a separate dry-run report built from the actual records before execution.
> Approving one item does not approve any other.

Package 00 deliverable. Written Dec 14, 2026. Sources: the canonical log
(`EXPLORATORY_REVIEW_PLAN.md` / REVIEW_LOG.md) and plan §6.

## Protocol (from plan §6 and the log guardrails)

1. **Dry-run report before execution.** List the affected record(s) by stable ID, the original value, the
   proposed value, the reason, and the reversible recovery method.
2. **Nothing silent.** No silent changes to garment IDs, wardrobe memberships, saved looks, plans or image
   associations. No cleanup bundled into a build installation or a hidden migration.
3. **Code and data stay separate.** Brand normalization in search or display, and title fallbacks in
   presentation, are code (Packages 04/05). Correcting Karim's stored records is data (this register).
4. **No paid AI or image generation** as part of any item unless Karim approves that paid action for that
   specific item.
5. **Locating records.** The log identifies records by what was visible on screen, not by database ID.
   Step one of every approved item is a **read-only lookup** that returns the stable ID(s) and current
   stored value(s).
   - On `local-first/migration` the closet is local-first: the log's R5 notes say "a local SQLite read
     gates Build from closet".
   - The lookup must also find any server-side mirror or sync copy, so both are corrected consistently or
     the divergence is documented.
6. **Automation guardrail.** The device harness must never mutate live data as part of verification (log
   Guardrails; #35 standing hazard).

---

## DCR-01 — Brand misspelling "Speir & Mackay" (#36)

| Field | Value |
|---|---|
| Finding | #36, severity "P2 (broader normalization P1 if it affects search/matching)" |
| Affected record(s) | The sport coat shown in `r4/D12–D13` (Item Detail; a real Business Wardrobe member with rich styling data). The record ID is not captured in the log and comes from the read-only lookup |
| Current value | `brand = "Speir & Mackay"` |
| Proposed value | `brand = "Spier & Mackay"` |
| Reason | Factual misspelling of the brand. Affects display and potentially brand search/matching (#41) |
| Scope extension (separate approval) | Plan §6: "inspect equivalent variants separately". Run a read-only listing of every distinct brand value close to "Spier/Speir & Mackay" (case, ampersand vs "and", spacing). Each variant found becomes its own sub-item needing its own approval |
| Recovery method | Before writing, export `{item_id, field, original_value, new_value, timestamp}` to a backup file kept outside the app data store. Revert by writing `original_value` back for each listed `item_id`. Touch only the brand field; ID, images and memberships stay unchanged |
| Not included | Search/display brand normalization. That is a code change in Package 05 (5.3/5.5) |

## DCR-02 — Retailer webpage screenshot stored as a garment image (#34)

| Field | Value |
|---|---|
| Finding | #34, severity "P2 (this instance; escalate only if widespread)". Related: #40 (provenance labelling, Package 04) |
| Affected record(s) | The **Mason Duffel** (TUMI) closet item, **second image** (`r4/D02–D03`). Record and image IDs come from the read-only lookup |
| Current value | Image 2 is a full screenshot of the TUMI retail webpage: embedded browser chrome, live price, "Out of Stock" badge |
| Proposed value | **Default: no change to the stored image.** Keep it as source evidence (plan §6, §7 "Original retailer screenshots: preserve source"). Package 04 labels it as the Original reference. **Optional, separate approval:** add an approved clean presentation asset alongside it, either a non-AI crop of the product region or a replacement photo Karim supplies. Any AI-generated replacement is a paid image operation needing its own explicit authorization |
| Reason | The image is unsuitable as a clean catalogue image, but the original reference is legitimate. Open question O-5: intentional source reference or import defect? |
| Scope extension (separate approval) | A read-only scan for other images showing browser chrome, which tells us whether the issue is widespread (the log's escalation condition). Report only |
| Recovery method | Additive only. The original image is never deleted, overwritten or reordered without approval. Revert by removing the added asset reference, recorded in the backup file with item ID and image slot |

## DCR-03 — Persisted outfit titles (#14, #59; also #13, #8, #22)

| Field | Value |
|---|---|
| Findings | #14 (P1, H06), #59 (P1), #13 (P1, H07), #8 (P2), #22 (P1) |
| Affected record(s) (as seen in the log) | "Stone bomber" (Home slide 1); "Black jake slim leg jeans - double supermove" (one identical title on **three different** outfits, Home slides 2–4); "Indigo raw straight-leg" (slide 5); "White forti jacquard terry cotton camp…" (Looks card); History tier variants "Navy herringbone - neo 2 suit & navy h…", "Navy herringbone - neo 2", "Navy herringbone" (same date, same tags). Record IDs come from the read-only lookup |
| Current value | Inventory-style titles derived from the anchor garment or data string, as listed |
| Proposed value | **Default: no persisted rename.** Package 04 (4.1) fixes presentation with a deterministic display fallback that leaves stored titles untouched. Per-record candidate display names may be proposed later for Karim's review. The plan's examples ("Stone & sand", "Navy tailoring") are **illustrative only, not authorized** |
| Reason | Titles read as product fields, truncate, and repeat across visually distinct outfits |
| Recovery method | If a persisted rename is ever approved: back up `{outfit_id, original_title}` first, and preferably store the editorial name in a separate field so the original stays in place. Revert by restoring `original_title` from the backup. Outfit identity must not depend on the title (plan 4.1) |

## DCR-04 — Stored placeholder title "No text description provided." (#61)

| Field | Value |
|---|---|
| Finding | #61, P2 |
| Affected record(s) | One Looks/History card from a selfie-review entry with no text input (`r6/` Batch B). Record ID comes from the read-only lookup |
| Current value | Card title shown as `"No text description provided."` |
| Proposed value | **Default: no stored change.** Package 04 adds a human-facing presentation fallback (plan §6 allows this in code). **Optional, separate approval:** replace the stored placeholder with an empty or null title so the fallback applies |
| Precondition | The dry run must first find out **whether the string is stored in the record or produced at render/response time**. The log shows only the rendered card. If it is not stored, this item has nothing to correct and closes as "no data change needed" |
| Recovery method | Back up `{record_id, original_value}` and restore it if needed |

## DCR-05 — Legacy artwork inconsistency (#2, #27, #40)

| Field | Value |
|---|---|
| Findings | #2 (P1), #27 (P1), #40 (P1/P2) |
| Affected record(s) | **None proposed.** |
| Current / proposed value | Keep existing assets. Reviewer instruction (log #40): "do NOT bulk-regenerate legacy images for consistency; new work follows editorial realism, existing pieces updated selectively" |
| Reason | Recorded so that any future per-item update has a home in this register |
| Approval | Each item needs its own approval **and** its own authorization for the paid image generation |
| Recovery method | Additive: keep the original artwork attached to the record. Revert by restoring the original image association |

---

## Out of scope for this register

- Wardrobe memberships: no corrections proposed. Membership changes are the user's own actions (#35/#42).
- The closet count (274 vs 267): not a data error. Open question O-7 for Karim.
- History retention (50 most recent): no change (plan §7).
