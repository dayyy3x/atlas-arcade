// ATLAS ARCADE — the player's real PS5 library.
//
// GET  → played titles from PSN, or linked:false when there's no token yet.
// POST → store an npsso token ({ npsso }). The token is written to disk and
//        never read back out; responses carry games only.
// DELETE → unlink: delete the stored token and forget cached account data.

import { isLinked, myProfile, playedTitles, setNpsso, unlinkPsn, type PsnGame, type PsnProfile } from "@/lib/psn";
import { freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

const TTL = 10 * 60_000;
let cache: { at: number; games: PsnGame[]; me: PsnProfile | null } | null = null;

export async function GET() {
  if (!isLinked()) {
    return Response.json({ ok: true, linked: false, games: [], me: null, ...freshness("disk") });
  }
  if (cache && Date.now() - cache.at < TTL) {
    return Response.json({ ok: true, linked: true, games: cache.games, me: cache.me, ...freshness("web", cache.at) });
  }
  try {
    // Profile failing shouldn't cost us the library — the header just falls back.
    const [games, me] = await Promise.all([playedTitles(), myProfile().catch(() => null)]);
    cache = { at: Date.now(), games, me };
    return Response.json({ ok: true, linked: true, games, me, ...freshness("web", cache.at) });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error("[arcade/psn]", msg);
    if (cache) {
      return Response.json({ ok: true, linked: true, games: cache.games, me: cache.me, error: msg, ...freshness("web", cache.at, true) });
    }
    // Linked but broken is NOT the same as unlinked — say which, so the UI
    // can tell the player his token expired instead of showing an empty shelf.
    return Response.json({ ok: false, linked: true, games: [], me: null, error: msg }, { status: 502 });
  }
}

export async function POST(req: Request) {
  let npsso = "";
  try {
    const body = await req.json();
    npsso = String(body?.npsso ?? "").trim();
  } catch {
    return Response.json({ ok: false, error: "bad json body" }, { status: 400 });
  }
  if (npsso.length < 32) return Response.json({ ok: false, error: "that doesn't look like an npsso token" }, { status: 400 });

  setNpsso(npsso);
  cache = null;
  try {
    const [games, me] = await Promise.all([playedTitles(), myProfile().catch(() => null)]);
    cache = { at: Date.now(), games, me };
    return Response.json({ ok: true, linked: true, count: games.length, onlineId: me?.onlineId ?? null });
  } catch (e) {
    return Response.json({ ok: false, linked: true, error: String((e as Error)?.message ?? e) }, { status: 502 });
  }
}

export function DELETE() {
  try {
    unlinkPsn();
    cache = null;
    return Response.json({ ok: true, linked: false });
  } catch (e) {
    console.error("[arcade/psn] unlink failed:", (e as Error)?.message);
    return Response.json({ ok: false, error: "The saved PSN sign-in couldn't be deleted." }, { status: 500 });
  }
}
