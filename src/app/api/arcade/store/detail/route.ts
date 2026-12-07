// ATLAS ARCADE — one title's cinematic detail (screenshots, trailer, blurb).

import { getStoreDetail } from "@/lib/arcadeStore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^(steam:\d{1,10}|xbox:[A-Z0-9]{8,16}|psn:[A-Za-z0-9_-]{4,60})$/i.test(id)) {
    return Response.json({ ok: false, error: "bad id" }, { status: 400 });
  }
  const detail = await getStoreDetail(id);
  if (!detail) return Response.json({ ok: false, error: "not found" }, { status: 404 });
  return Response.json({ ok: true, detail });
}
