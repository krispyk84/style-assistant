# Project Rotation — Non-Destructive Integration Plan (prepared, not executed)

**Status: plan only.** Nothing below has been run. No push, no merge, no
change to `development/local-first` or any other branch.

## Current state

`feature/project-rotation-r0-implementation` is 39 commits ahead of
`origin/development/local-first` (122 files changed, +34,329/-120 lines),
entirely additive at the database layer (migrations `0006`-`0011`, no
destructive change to any existing table/column) and additive at the
application layer (new screens, new domain modules, new settings — no
removal or behavioral change to any pre-Rotation screen or flow this
effort didn't explicitly touch). `tsc --noEmit` is clean; the full test
suite is green (exact numbers in the consolidated Package 7 report).

## Proposed integration sequence, when Karim is ready

1. **Re-verify provenance immediately before integrating** — re-fetch
   `origin/development/local-first`, confirm it has not moved since this
   branch's base commit (`da7ad80e`); if it has, rebase/re-verify rather
   than assuming the base is still current.
2. **Merge (not rebase) `feature/project-rotation-r0-implementation` into
   a fresh integration point off the current canonical tip**, preserving
   full commit history for anyone auditing this effort later — the same
   precedent this incident's own `integration/refinement-on-recovery-
   baseline` → `development/local-first` consolidation already used.
3. **Re-run the full deploy-preflight guard** against the merged result
   before any push, exactly as every prior consolidation round in this
   incident did.
4. **Push only on Karim's separate, explicit authorization** of that exact
   command — never as an automatic consequence of "the branch is ready."
5. **Update `CLAUDE.md`** to note Rotation's new modules/conventions
   (the Closet-tools Care entry point, the wear-tracking/care-service/
   availability-resolver layering, the `GARMENT_CARE_PROFILES` precedent)
   the same way the original consolidation updated it for the canonical
   branch itself — a documentation step, not a behavioral one.
6. **Do not wire Package 6's availability enforcement into any UI
   surface beyond what Package 7A already added** as part of this same
   integration — that boundary stays exactly where the authorization put
   it unless a future, separate authorization changes it.

## Why this is safe to defer

Every migration in this chain is additive; build 11 (and, by the same
mechanism, `development/local-first`'s own current tip) was concretely
proven in Package 7F to tolerate a database that has already been through
the full chain. There is no forcing function requiring this integration to
happen on any particular timeline — the branch can sit, be reviewed, and
be re-verified for as long as Karim wants before it moves.
