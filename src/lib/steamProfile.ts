// ATLAS ARCADE — the parts of a Steam profile that other people can't see.
//
// Steam's public page leaves out games and recent activity unless the player shares
// them. The Steam client keeps both on this PC, so they're read from there:
//   • userdata/<account>/config/localconfig.vdf       — playtime and last played
//   • userdata/<account>/config/librarycache/<app>.json — achievements and their icons
// Everything is read only. Nothing is sent anywhere.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { libraryRoots } from "@/lib/steamLocal";

export interface ProfileBadge { img: string; title: string; url: string }
export interface ProfileFriend { name: string; status: string; state: "online" | "offline" | "in-game"; level: number | null; avatar: string; url: string }
export interface ProfileShowcase { img: string; caption: string; url: string }
export interface RecentGame {
  appid: string;
  name: string;
  hours: number;
  /** Unix seconds. */
  lastPlayed: number;
  minutes2wk: number;
  achievements: { done: number; total: number; rare: number | null; icons: { img: string; name: string }[] } | null;
}
export interface PublicProfile {
  status: string | null;
  badges: ProfileBadge[];
  /** Totals Steam prints beside its links, by label: "Badges", "Artwork", "Friends"… */
  counts: Record<string, number>;
  friends: ProfileFriend[];
  artwork: ProfileShowcase[];
}

const decode = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** Only Steam's own addresses make it to the page. */
const steamUrl = (s: string | undefined) => {
  const u = (s ?? "").replace(/&amp;/g, "&");
  return /^https:\/\/([a-z0-9-]+\.)*(steamcommunity\.com|steamstatic\.com|steamusercontent\.com|akamaihd\.net)\/[^\s"'<>\\]*$/i.test(u) ? u : "";
};

/** Read what Steam shows everyone out of the profile page's HTML. */
export function parseProfilePage(html: string): PublicProfile {
  const counts: Record<string, number> = {};
  for (const m of html.matchAll(/count_link_label">([^<]+)<\/span>[\s\S]{0,120}?profile_count_link_total">\s*([\d,]+)/g)) counts[decode(m[1])] = Number(m[2].replace(/,/g, ""));
  const games = html.match(/([\d,]+) games in library/)?.[1];
  if (games && counts.Games === undefined) counts.Games = Number(games.replace(/,/g, ""));

  const badges = [...html.matchAll(/profile_badges_badge[^>]*data-tooltip-html="([^"]*)"[^>]*>\s*<a href="([^"]+)">\s*<img src="([^"]+)"/g)]
    .map((m) => ({ title: decode(m[1].replace(/&lt;br&gt;/g, ". ")), url: steamUrl(m[2]), img: steamUrl(m[3]) })).filter((b) => b.img);

  const friends = html.split(/class="friendBlock persona /).slice(1).map((c): ProfileFriend | null => {
    const raw = c.match(/^([a-z-]+)/)?.[1];
    const state = raw === "online" || raw === "in-game" ? raw : "offline";
    const body = c.match(/friendBlockContent">([\s\S]*?)<br/)?.[1];
    const level = c.match(/friendPlayerLevelNum">(\d+)/)?.[1];
    return body === undefined ? null : {
      name: decode(body), state, level: level ? Number(level) : null,
      status: decode(c.match(/friendSmallText">([\s\S]*?)<\/span>/)?.[1] ?? ""),
      avatar: steamUrl(c.match(/<img src="([^"]+)"/)?.[1]), url: steamUrl(c.match(/friendBlockLinkOverlay" href="([^"]+)"/)?.[1]),
    };
  }).filter((f): f is ProfileFriend => !!f);

  const artwork = [...html.matchAll(/class="screenshot_showcase_primary[\s\S]{0,400}?href="([^"]+)"[\s\S]{0,200}?src="([^"]+)"[\s\S]{0,200}?screenshot_showcase_itemname">([\s\S]*?)<\/div>/g)]
    .map((m) => ({ url: steamUrl(m[1]), img: steamUrl(m[2]), caption: decode(m[3]) })).filter((a) => a.img);

  const status = html.match(/profile_in_game_header">([^<]+)</)?.[1];
  return { status: status ? decode(status) : null, badges, counts, friends, artwork };
}

type Vdf = { [k: string]: Vdf | string };
function parseVdf(text: string): Vdf {
  const root: Vdf = {}, stack: Vdf[] = [root];
  let key: string | null = null;
  for (const m of text.matchAll(/"((?:[^"\\]|\\.)*)"|([{}])/g)) {
    const top = stack[stack.length - 1];
    if (m[2] === "{") { const n: Vdf = {}; top[key ?? ""] = n; stack.push(n); key = null; }
    else if (m[2] === "}") { if (stack.length > 1) stack.pop(); key = null; }
    else if (key === null) key = m[1];
    else { top[key] = m[1]; key = null; }
  }
  return root;
}
/** Walk down by name. Steam changes the capitals in these files between versions. */
const dig = (v: Vdf, ...path: string[]): Vdf | null => {
  let at: Vdf | string | undefined = v;
  for (const p of path) {
    if (!at || typeof at === "string") return null;
    const k: string | undefined = Object.keys(at).find((x) => x.toLowerCase() === p.toLowerCase());
    at = k ? at[k] : undefined;
  }
  return at && typeof at !== "string" ? at : null;
};

const names = new Map<string, string>();
/** Installed games name themselves; anything else is looked up once in the store. */
async function nameOf(root: string, appid: string): Promise<string | null> {
  const known = names.get(appid);
  if (known) return known;
  for (const r of libraryRoots(root)) {
    try {
      const n = readFileSync(join(r, "steamapps", `appmanifest_${appid}.acf`), "utf8").match(/"name"\s+"([^"]*)"/i)?.[1];
      if (n) { names.set(appid, n); return n; }
    } catch { /* not in this library */ }
  }
  try {
    const j = await (await fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=basic&l=en`, { signal: AbortSignal.timeout(8000) })).json();
    const n = j?.[appid]?.data?.name;
    if (typeof n === "string" && n) { names.set(appid, n); return n; }
  } catch { /* offline: this one is left out below */ }
  return null;
}

interface CachedAchievement { strName?: string; strImage?: string; bAchieved?: boolean; flAchieved?: number; rtUnlocked?: number }
function achievementsOf(dir: string, appid: string): RecentGame["achievements"] {
  try {
    const rows = JSON.parse(readFileSync(join(dir, "librarycache", `${appid}.json`), "utf8")) as [string, { data?: Record<string, unknown> }][];
    const d = rows.find((r) => r[0] === "achievements")?.[1]?.data;
    const total = Number(d?.nTotal ?? 0), done = Number(d?.nAchieved ?? 0);
    if (!total) return null;
    const got = [...((d?.vecHighlight ?? []) as CachedAchievement[]), ...((d?.vecAchievedHidden ?? []) as CachedAchievement[])].filter((a) => a.bAchieved);
    return {
      done, total,
      // Steam calls it rare when under 10% of players have it. Only count when every one is listed.
      rare: got.length >= done ? got.filter((a) => (a.flAchieved ?? 100) < 10).length : null,
      // Newest first; ones unlocked together run from the end of the list, as on Steam.
      icons: got.reverse().sort((a, b) => (b.rtUnlocked ?? 0) - (a.rtUnlocked ?? 0)).map((a) => ({ img: steamUrl(a.strImage), name: a.strName ?? "" })).filter((a) => a.img).slice(0, 8),
    };
  } catch { return null; }
}

/** The games this account played last, newest first, from Steam's files on this PC. */
export async function recentGames(root: string, steamId: string, max = 6): Promise<RecentGame[]> {
  const dir = join(root, "userdata", String(BigInt(steamId) - BigInt("0x0110000100000000")), "config");
  let apps: Vdf | null = null;
  try { apps = dig(parseVdf(readFileSync(join(dir, "localconfig.vdf"), "utf8")), "UserLocalConfigStore", "Software", "Valve", "Steam", "apps"); }
  catch { return []; }
  const two = Date.now() / 1000 - 14 * 86400;
  const played = Object.entries(apps ?? {}).flatMap(([appid, v]) => {
    if (typeof v === "string" || !/^\d{1,10}$/.test(appid)) return [];
    const lastPlayed = Number(v.LastPlayed ?? 0), minutes = Number(v.Playtime ?? 0);
    // Steam leaves the two-week figure behind after it stops being true.
    return lastPlayed && minutes ? [{ appid, lastPlayed, minutes, minutes2wk: lastPlayed > two ? Number(v.Playtime2wks ?? 0) : 0 }] : [];
  }).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, max);
  const out = await Promise.all(played.map(async (p): Promise<RecentGame | null> => {
    const name = await nameOf(root, p.appid);
    return name ? { appid: p.appid, name, hours: Math.round(p.minutes / 6) / 10, lastPlayed: p.lastPlayed, minutes2wk: p.minutes2wk, achievements: achievementsOf(dir, p.appid) } : null;
  }));
  return out.filter((g): g is RecentGame => !!g);
}
