// ATLAS ARCADE — real Steam alerts.
// Steam records per-app state in appmanifest StateFlags (a bitmask). We read it
// straight off disk, so "needs update" / "downloading" / "paused" here is what
// the Steam client itself would show. Game announcements are folded in from the
// public ISteamNews feed. Nothing is invented — if there's nothing to report the
// list comes back empty.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { steamRoot, libraryRoots, freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

// Valve's EAppState bitmask (the bits we care about).
const S_UPDATE_REQUIRED = 2;
const S_FULLY_INSTALLED = 4;
const S_UPDATE_QUEUED = 8;
const S_UPDATE_RUNNING = 16;
const S_UPDATE_PAUSED = 32;
const S_DOWNLOADING = 8192;

export interface Alert {
  id: string;
  kind: "update" | "downloading" | "paused" | "news";
  title: string;
  detail: string;
  appid: string;
  capsule: string;
  ts: number;
  url?: string;
}

const gb = (b: number) => (b / 1024 ** 3);
const human = (b: number) => (b >= 1024 ** 3 ? `${gb(b).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);

export async function GET() {
  const root = steamRoot();
  if (!root) return Response.json({ ok: false, error: "Steam install not found", alerts: [], ...freshness("disk") });

  const alerts: Alert[] = [];
  const seen = new Set<string>();
  const installed: Array<{ appid: string; name: string; last: number }> = [];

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

        const state = Number(pick("StateFlags")) || 0;
        const toDl = Number(pick("BytesToDownload")) || 0;
        const done = Number(pick("BytesDownloaded")) || 0;
        const lastUpdated = Number(pick("LastUpdated")) || 0;
        const capsule = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg`;
        installed.push({ appid, name, last: Number(pick("LastPlayed")) || 0 });

        // Actively moving bytes.
        if (state & (S_DOWNLOADING | S_UPDATE_RUNNING)) {
          const pct = toDl > 0 ? Math.min(100, Math.round((done / toDl) * 100)) : 0;
          alerts.push({
            id: `dl-${appid}`, kind: "downloading", appid, capsule, ts: lastUpdated,
            title: `${name} is downloading`,
            detail: toDl > 0 ? `${pct}% · ${human(done)} of ${human(toDl)}` : "in progress",
          });
          continue;
        }
        if (state & S_UPDATE_PAUSED) {
          alerts.push({
            id: `pause-${appid}`, kind: "paused", appid, capsule, ts: lastUpdated,
            title: `${name} update paused`,
            detail: toDl > 0 ? `${human(toDl - done)} remaining` : "resume in Steam",
          });
          continue;
        }
        // Installed but Steam has flagged a pending update.
        if ((state & S_UPDATE_REQUIRED) && (state & S_FULLY_INSTALLED)) {
          const remain = Math.max(0, toDl - done);
          alerts.push({
            id: `upd-${appid}`, kind: "update", appid, capsule, ts: lastUpdated,
            title: `${name} needs an update`,
            detail: remain > 0 ? `${human(remain)} to download` : (state & S_UPDATE_QUEUED ? "queued" : "ready to update"),
          });
        }
      } catch { /* skip unreadable manifest */ }
    }
  }

  // Fold in the newest announcement for the games he actually plays.
  installed.sort((a, b) => b.last - a.last);
  const top = installed.slice(0, 4);
  const news = await Promise.all(top.map(async (g) => {
    try {
      const r = await fetch(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${g.appid}&count=1&maxlength=160`,
        { cache: "no-store", signal: AbortSignal.timeout(7000) });
      if (!r.ok) return null;
      const j = await r.json();
      const n = j?.appnews?.newsitems?.[0];
      if (!n?.title) return null;
      return {
        id: `news-${g.appid}-${n.date}`, kind: "news" as const, appid: g.appid,
        capsule: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/capsule_231x87.jpg`,
        ts: Number(n.date) || 0,
        title: String(n.title),
        detail: `${g.name} · ${String(n.feedlabel ?? "Steam")}`,
        url: String(n.url ?? ""),
      };
    } catch { return null; }
  }));

  for (const n of news) if (n) alerts.push(n);

  // Actionable state first, then newest.
  const rank = (k: Alert["kind"]) => (k === "downloading" ? 0 : k === "paused" ? 1 : k === "update" ? 2 : 3);
  alerts.sort((a, b) => rank(a.kind) - rank(b.kind) || b.ts - a.ts);

  const actionable = alerts.filter((a) => a.kind !== "news").length;
  // The actionable half is disk (always current). The news half is web and can
  // come back empty when Steam is unreachable — that's a partial degrade, and
  // the bell shouldn't imply "no announcements" when it means "couldn't ask".
  const newsDegraded = top.length > 0 && news.every((n) => n === null);
  return Response.json({ ok: true, count: alerts.length, actionable, alerts, ...freshness("mixed", Date.now(), newsDegraded) });
}
