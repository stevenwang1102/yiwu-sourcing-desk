import type { DfsLookupResponse } from "./types";
import { measuredDraftsFromLookup, shouldAutoWriteLookup } from "./library-write";

/**
 * Same auto-write as the data desk: a finished volume result with rows.
 * Call this only after the user starts a run. Opening the page is not a run.
 * Ideas, trends, errors, and 0-row results do not write. Merge rules stay in the measured library.
 */
export function pickVolumeWrite(body: { ok: true; volume: DfsLookupResponse } | { ok: false }) {
  if (!body.ok || body.volume.mode !== "volume") return { write: false as const, drafts: [] };
  const signal = { ok: true, mode: body.volume.mode, rowCount: body.volume.rows.length };
  if (!shouldAutoWriteLookup("search", signal)) return { write: false as const, drafts: [] };
  return { write: true as const, drafts: measuredDraftsFromLookup(body.volume) };
}
