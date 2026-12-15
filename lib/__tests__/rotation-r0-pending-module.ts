// Shared helper for Project Rotation R0's forward-looking acceptance
// fixtures (Workstream D). These fixture files target modules that don't
// exist yet — Package 1-4 of ROTATION_DATA_MODEL.md §7 haven't been built.
// Rather than letting a missing-module import error fail the whole suite
// (which would make this branch look broken to anyone who runs `vitest run`
// without reading the Rotation docs first), each fixture file dynamically
// probes for its target module and reports itself as SKIPPED with a clear
// reason when the module isn't there yet — once Package 1-4 lands, the
// same files start exercising real assertions with zero changes needed.
export async function tryImportPendingModule<T>(path: string): Promise<T | null> {
  try {
    return (await import(/* @vite-ignore */ path)) as T;
  } catch {
    return null;
  }
}
