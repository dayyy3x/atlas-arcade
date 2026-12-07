// ATLAS ARCADE — PSN friends + who's online, for the quick bar.
//
// Presence for 417 friends is ~9 batched calls, so this caches hard. A failure
// serves the last good copy rather than reporting "0 online", which would read
// as a fact rather than a gap.

import { friendsWithPresence, isLinked, type PsnFriend } from "@/lib/psn";
import { freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

const TTL = 3 * 60_000;
let cache: { at: number; total: number; online: PsnFriend[] } | null = null;

export async function GET() {
  if (!isLinked()) {
    return Response.json({ ok: true, linked: false, total: 0, online: [], ...freshness("disk") });
  }
  if (cache && Date.now() - cache.at < TTL) {
    return Response.json({ ok: true, linked: true, total: cache.total, online: cache.online, ...freshness("web", cache.at) });
  }
  try {
    const { total, online } = await friendsWithPresence();
    cache = { at: Date.now(), total, online };
    return Response.json({ ok: true, linked: true, total, online, ...freshness("web", cache.at) });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error("[arcade/psn/friends]", msg);
    if (cache) {
      return Response.json({ ok: true, linked: true, total: cache.total, online: cache.online, error: msg, ...freshness("web", cache.at, true) });
    }
    return Response.json({ ok: false, linked: true, total: 0, online: [], error: msg }, { status: 502 });
  }
}
