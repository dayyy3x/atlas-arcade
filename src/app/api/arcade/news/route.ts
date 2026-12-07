// ATLAS ARCADE — Community feed. REAL Steam news/announcements for the games
// actually installed on this machine. Uses Steam's public ISteamNews endpoint,
// which needs no API key. Appids are read from the local library (never from
// the client) and validated as digits, so nothing user-supplied hits the URL.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { steamRoot, libraryRoots, freshness, faultInjected } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

// Last set of items that actually came back. Steam's news endpoint is the one
// arcade web read with no cache at all, so an outage used to render as a
// confidently empty Community feed.
let lastGood: { at: number; items: NewsItem[] } | null = null;

interface NewsItem {
  appid: string;
  game: string;
  title: string;
  url: string;
  source: string;
  date: number;
  capsule: string;
}

/** Installed appids, most-recently-played first. */
function recentAppids(limit: number): Array<{ appid: string; name: string; last: number }> {
  const root = steamRoot();
  if (!root) return [];
  const out: Array<{ appid: string; name: string; last: number }> = [];
  const seen = new Set<string>();
  for (const lib of libraryRoots(root)) {
    const sa = path.join(lib, "steamapps");
    let files: string[] = [];
    try { files = readdirSync(sa).filter((f) => /^appmanifest_\d+\.acf$/.test(f)); } catch { continue; }
    for (const f of files) {
      try {
        const t = readFileSync(path.join(sa, f), "utf8");
        const pick = (k: string) => t.match(new RegExp(`"${k}"\\s+"([^"]*)"`, "i"))?.[1] ?? "";
        const appid = pick("appid");
        const name = pick("name");
        if (!/^\d{1,10}$/.test(appid) || !name || seen.has(appid)) continue;
        if (/^(Steamworks|Steam Linux Runtime|Proton|SteamVR)/i.test(name)) continue;
        seen.add(appid);
        out.push({ appid, name, last: Number(pick("LastPlayed")) || 0 });
      } catch { /* skip */ }
    }
  }
  out.sort((a, b) => b.last - a.last);
  return out.slice(0, limit);
}

export async function GET(req: Request) {
  const forceFail = faultInjected(req);
  // Pull news for the handful of games he actually plays, then merge + sort.
  const games = recentAppids(6);
  if (!games.length) return Response.json({ ok: false, error: "no installed games found", items: [], ...freshness("disk") });

  const results = forceFail ? [] : await Promise.all(games.map(async (g) => {
    const url = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${g.appid}&count=2&maxlength=220`;
    try {
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!r.ok) return [];
      const j = await r.json();
      const items = j?.appnews?.newsitems ?? [];
      return items.map((n: Record<string, unknown>): NewsItem => ({
        appid: g.appid,
        game: g.name,
        title: String(n.title ?? "").trim(),
        url: String(n.url ?? ""),
        source: String(n.feedlabel ?? "Steam"),
        date: Number(n.date) || 0,
        capsule: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/capsule_231x87.jpg`,
      }));
    } catch { return []; }
  }));

  const items = results.flat()
    .filter((n: NewsItem) => n.title)
    .sort((a: NewsItem, b: NewsItem) => b.date - a.date)
    .slice(0, 8);

  if (!items.length && lastGood) {
    return Response.json({ ok: true, count: lastGood.items.length, items: lastGood.items, ...freshness("web", lastGood.at, true) });
  }
  if (items.length) lastGood = { at: Date.now(), items };
  return Response.json({ ok: true, count: items.length, items, ...freshness("web", Date.now(), !items.length) });
}
