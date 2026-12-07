// ATLAS ARCADE — the player's real PSN trophies (Trophy Collection), for the PlayStation tab.
// Reuses the linked npsso → access token; returns the level/tally summary plus
// per-game progress. Never exposes the token.

import { isLinked, trophySummary, trophyTitles } from "@/lib/psn";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isLinked()) return Response.json({ ok: false, linked: false, error: "PSN not linked" }, { status: 200 });
  try {
    const [summary, titles] = await Promise.all([trophySummary(), trophyTitles(50)]);
    return Response.json({ ok: true, linked: true, summary, titles });
  } catch (e) {
    return Response.json({ ok: false, linked: true, error: String((e as Error)?.message ?? e) }, { status: 200 });
  }
}
