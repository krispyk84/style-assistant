// Shared helper for Project Rotation R0's forward-looking acceptance
// fixtures (Workstream D). These fixture files target modules that don't
// exist yet — Package 1-4 of ROTATION_DATA_MODEL.md §7 haven't been built.
// Rather than letting a missing-module import error fail the whole suite
// (which would make this branch look broken to anyone who runs `vitest run`
// without reading the Rotation docs first), each fixture file dynamically
// probes for its target module and reports itself as SKIPPED with a clear
// reason when the module isn't there yet — once Package 1-4 lands, the
// same files start exercising real assertions with zero changes needed.
//
// Takes a THUNK, not a path string (Package 1/2's real-implementation
// pass found and fixed a latent bug here: a bare relative path string
// passed through to a dynamic `import()` INSIDE this file resolves
// relative to THIS file's own location, not the caller's — so
// `tryImportPendingModule('../wear-service')` called from
// `lib/wear-tracking/__tests__/` was silently resolving against
// `lib/__tests__/../wear-service`, never the real module, and every
// fixture using the old string-path form would have kept reporting
// "skipped" forever even after its target module existed). Writing the
// `import('../wear-service')` literal lexically inside the CALLING file
// and passing it in as a thunk makes the relative specifier resolve
// correctly regardless of where this helper itself lives.
export async function tryImportPendingModule<T>(importer: () => Promise<T>): Promise<T | null> {
  try {
    return await importer();
  } catch (err) {
    // Only swallow an actual module-resolution failure ("the target
    // doesn't exist yet") as "pending" — a real error thrown by code
    // INSIDE an existing module must still fail the test loudly, never
    // get silently relabeled as "not built yet."
    const message = err instanceof Error ? err.message : String(err);
    if (/Cannot find module|Failed to resolve import|Failed to load url|cannot find module/i.test(message)) {
      return null;
    }
    throw err;
  }
}
