import { runPick } from "@/lib/dfs/client";
import { PICK_BROWSE_REJECTION } from "@/lib/dfs/pick";
import { connection } from "next/server";

export const maxDuration = 300;

export async function POST(request: Request) {
  await connection();
  const raw = await request.json().catch(() => null);
  const result = await runPick(raw);
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  await connection();
  return Response.json(PICK_BROWSE_REJECTION, { status: 405, headers: { "Cache-Control": "no-store" } });
}
