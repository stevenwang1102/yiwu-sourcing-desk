import { serpStubPayload, serpStubRejected } from "@/lib/dfs/serp-stub";
import { hasCredentials } from "@/lib/dfs/validate";
import { connection } from "next/server";

export async function GET() {
  await connection();
  const configured = hasCredentials(process.env.DATAFORSEO_LOGIN, process.env.DATAFORSEO_PASSWORD) != null;
  return Response.json(serpStubPayload(configured), { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  await connection();
  return Response.json(serpStubRejected(), { status: 501, headers: { "Cache-Control": "no-store" } });
}
