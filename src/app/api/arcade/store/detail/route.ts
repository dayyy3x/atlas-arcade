// ATLAS ARCADE — one title's cinematic detail (screenshots, trailer, blurb).

import { getStoreDetail } from "@/lib/arcadeStore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id || !/^(steam|xbox|playstation):/.test(id)) {
    return Response.json({ ok: false, error: "bad id" }, { status: 400 });
  }
  const detail = await getStoreDetail(id);
  if (!detail) return Response.json({ ok: false, error: "not found" }, { status: 404 });
  return Response.json({ ok: true, detail });
}
