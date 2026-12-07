// ATLAS ARCADE — search all of Steam, for games that aren't in today's lists.

import { searchSteam } from "@/lib/arcadeStore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json({ ok: true, items: [] });
  try { return Response.json({ ok: true, items: await searchSteam(q) }); }
  catch (e) {
    console.error("[arcade/store/search]", (e as Error)?.message);
    return Response.json({ ok: false, items: [], error: "Steam search didn't answer" }, { status: 502 });
  }
}
