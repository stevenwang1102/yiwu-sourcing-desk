import { buildSharedDesk } from "@/lib/desk/shared-map";
import type { DfsLookupResponse, DfsSerpResponse } from "@/lib/dfs/types";
import volumeSeed from "@/lib/desk/seed/dfs-3c-volume.json";
import serpSeed from "@/lib/desk/seed/dfs-3c-serp.json";
import { connection } from "next/server";

function asVolume(value: unknown): DfsLookupResponse {
  if (!value || typeof value !== "object") throw new Error("共享搜索量记录不完整。");
  const row = value as DfsLookupResponse;
  if (!row.ok || row.mode !== "volume" || !Array.isArray(row.rows) || typeof row.fetchedAt !== "string") {
    throw new Error("共享搜索量记录不完整。");
  }
  return row;
}

function asSerp(value: unknown): DfsSerpResponse {
  if (!value || typeof value !== "object") throw new Error("共享搜索观察记录不完整。");
  const row = value as DfsSerpResponse;
  if (!row.ok || !Array.isArray(row.organicSlots) || typeof row.keyword !== "string") {
    throw new Error("共享搜索观察记录不完整。");
  }
  return row;
}

/** Committed shared batch. This route does not call DataForSEO and does not read credentials. */
export async function GET() {
  await connection();
  const body = buildSharedDesk(asVolume(volumeSeed), asSerp(serpSeed));
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
