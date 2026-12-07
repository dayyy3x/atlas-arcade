// ATLAS ARCADE — the signed-in Steam account (real).
// Persona name / account name / SteamID64 come from config/loginusers.vdf;
// the avatar is Steam's own on-disk cache, served back via /api/arcade/avatar.

import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { steamRoot, currentUser, freshness, faultInjected } from "@/lib/steamLocal";
import { parseProfilePage, recentGames, type PublicProfile } from "@/lib/steamProfile";

export const dynamic = "force-dynamic";

// Steam rate-limits bursts to the profile page, and the home screen can ask for
// this more than once per load. Cache the assembled profile in-process so we hit
// steamcommunity.com at most once every few minutes.
let cache: { at: number; data: unknown } | null = null;
const TTL = 15 * 60_000;
// Steam throttles the profile page unpredictably. Keep the last cosmetics that
// DID resolve so a rate-limited scrape never blanks level/badge/background.
let lastDeco: Record<string, string> | null = null;
let lastDecoAt = 0;
let lastPage: PublicProfile | null = null;
// The last page that worked, kept on disk so a restart or a busy Steam never blanks the profile.
const SAVED = process.env.ARCADE_PROFILE_FILE || join(process.cwd(), ".arcade-profile.json");
let loadedFor = "";
// Steam answers "too many requests" for a while once annoyed, so a refusal earns a pause.
const PAUSE = 5 * 60_000;
let triedAt = 0;
function restore(steamId: string) {
  if (loadedFor === steamId) return;
  loadedFor = steamId; lastDeco = null; lastPage = null; cache = null;
  try {
    const j = JSON.parse(readFileSync(SAVED, "utf8"));
    if (j?.steamId === steamId && j.page && j.deco) { lastPage = j.page; lastDeco = j.deco; lastDecoAt = Number(j.at) || 0; }
  } catch { /* nothing saved yet */ }
}

export async function GET(req: Request) {
  const forceFail = faultInjected(req);
  const who = steamRoot();
  const me = who ? currentUser(who) : null;
  if (me) restore(me.steamId);
  if (!forceFail && cache && Date.now() - cache.at < TTL) {
    // Recent activity is on this PC, so it's read fresh even when the page is cached.
    const root = steamRoot(), u = root ? currentUser(root) : null;
    return Response.json({ ...(cache.data as object), ...(root && u ? { recent: await recentGames(root, u.steamId) } : {}), ...freshness("mixed", cache.at) });
  }

  const root = steamRoot();
  if (!root) return Response.json({ ok: false, error: "Steam install not found", ...freshness("disk") });

  const u = currentUser(root);
  if (!u) return Response.json({ ok: false, error: "no signed-in Steam account found", ...freshness("disk") });

  // Steam's community XML view is public and keyless — it carries the things
  // the local files don't (member-since, live online state, VAC/trade status,
  // bio). Best-effort: if the profile is private or the fetch fails we still
  // return the local data rather than blocking the panel.
  const community: Record<string, string> = {};
  try {
    const r = await fetch(`https://steamcommunity.com/profiles/${u.steamId}?xml=1`, {
      cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const xml = await r.text();
      const tag = (t: string) => {
        const m = xml.match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`, "i"));
        return (m?.[1] ?? "").trim();
      };
      for (const t of ["onlineState", "stateMessage", "privacyState", "avatarFull",
                       "memberSince", "location", "realname", "summary", "headline",
                       "vacBanned", "tradeBanState", "isLimitedAccount", "hoursPlayed2Wk"]) {
        const v = tag(t);
        if (v) community[t] = v;
      }
    }
  } catch { /* offline / private — local data still stands */ }

  // The rendered profile page carries the cosmetics the XML doesn't: Steam
  // level, the animated avatar frame, the animated profile background, and the
  // showcased badge. Scraped with curl — steamcommunity.com hard-429s Node's
  // fetch (client-fingerprint rejection), while curl on the same box gets 200.
  const deco: Record<string, string> = {};
  try {
    if (forceFail) throw new Error("forced fetch failure (__failFetch)");
    if (Date.now() - triedAt < PAUSE) throw new Error("waiting before asking Steam again");
    const html = await new Promise<string>((resolve, reject) => {
      execFile("curl", [
        "-s", "--compressed", "--max-time", "12",
        "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        `https://steamcommunity.com/profiles/${u.steamId}/?l=english`,
      ], { maxBuffer: 8 * 1024 * 1024, timeout: 15_000 }, (err, stdout) => {
        if (err) reject(err); else resolve(stdout);
      });
    });

    // An error page is still HTML, and parts of it look like a profile.
    if (!/class="[^"]*\bprofile_page\b/.test(html)) { triedAt = Date.now(); throw new Error("Steam didn't send the profile"); }
    lastPage = parseProfilePage(html);

    // Level — anchor on the persona_level label so friends' levels don't win.
    const lvl = html.match(/persona_level">Level[\s\S]{0,200}?friendPlayerLevelNum">(\d+)</)?.[1];
    if (lvl) deco.level = lvl;

    // Animated avatar frame (sits over the avatar, like Steam).
    const frame = html.match(/profile_avatar_frame[\s\S]{0,900}?<img src="([^"]+)"/)?.[1];
    if (frame) deco.avatarFrame = frame;

    // Animated profile background.
    const bgBlock = html.match(/profile_animated_background[\s\S]{0,900}?<\/video>/)?.[0] ?? "";
    const webm = bgBlock.match(/<source src="([^"]+\.webm)"/)?.[1];
    const mp4 = bgBlock.match(/<source src="([^"]+\.mp4)"/)?.[1];
    const poster = bgBlock.match(/poster="([^"]+)"/)?.[1];
    if (webm) deco.bgWebm = webm;
    if (mp4) deco.bgMp4 = mp4;
    if (poster) deco.bgPoster = poster;

    // Showcased badge.
    const badgeBlock = html.match(/favorite_badge[\s\S]{0,900}?<\/a>/)?.[0] ?? "";
    const bName = badgeBlock.match(/class="name ellipsis">([^<]+)</)?.[1];
    const bXp = badgeBlock.match(/class="xp">([^<]+)</)?.[1];
    const bIcon = badgeBlock.match(/<img src="([^"]+)"/)?.[1];
    if (bName) deco.badgeName = bName.trim();
    if (bXp) deco.badgeXp = bXp.trim();
    if (bIcon) deco.badgeIcon = bIcon;
  } catch { /* cosmetics are optional */ }

  // Fresh scrape got throttled? Fall back to the last set that worked — and
  // remember that we did, so the payload doesn't present old cosmetics as new.
  let decoStale = false;
  let decoAt = Date.now();
  if (!deco.level && !deco.bgWebm && !deco.badgeName && lastDeco) {
    Object.assign(deco, lastDeco);
    decoStale = true;
    decoAt = lastDecoAt;
  } else if (deco.level || deco.bgWebm || deco.badgeName) {
    lastDeco = { ...deco };
    lastDecoAt = Date.now();
    try { writeFileSync(SAVED, JSON.stringify({ steamId: u.steamId, at: lastDecoAt, deco, page: lastPage }), "utf8"); } catch { /* it's only a convenience */ }
  }

  const payload = {
    ok: true,
    status: lastPage?.status ?? null,
    badges: lastPage?.badges ?? [],
    counts: lastPage?.counts ?? {},
    topFriends: lastPage?.friends ?? [],
    artwork: lastPage?.artwork ?? [],
    recent: await recentGames(root, u.steamId),
    level: deco.level ? Number(deco.level) : null,
    avatarFrame: deco.avatarFrame ?? null,
    bgWebm: deco.bgWebm ?? null,
    bgMp4: deco.bgMp4 ?? null,
    bgPoster: deco.bgPoster ?? null,
    badgeName: deco.badgeName ?? null,
    badgeXp: deco.badgeXp ?? null,
    badgeIcon: deco.badgeIcon ?? null,
    steamId: u.steamId,
    accountName: u.accountName,
    persona: u.persona,
    hasAvatar: !!u.avatarPath,
    avatar: u.avatarPath ? "/api/arcade/avatar" : (community.avatarFull ?? null),
    avatarFull: community.avatarFull ?? null,
    onlineState: community.onlineState ?? null,
    stateMessage: community.stateMessage ?? null,
    privacyState: community.privacyState ?? null,
    memberSince: community.memberSince ?? null,
    location: community.location ?? null,
    realname: community.realname ?? null,
    summary: community.summary ?? null,
    vacBanned: community.vacBanned === "1",
    tradeBanState: community.tradeBanState ?? null,
    limited: community.isLimitedAccount === "1",
    hoursPlayed2Wk: community.hoursPlayed2Wk ? Number(community.hoursPlayed2Wk) : null,
    profileUrl: `https://steamcommunity.com/profiles/${u.steamId}`,
    // Identity (persona/steamId/avatar) is disk and always current; only the
    // scraped cosmetics can be stale, so the tell belongs on them alone.
    ...freshness("mixed", decoAt, decoStale),
  };
  // Only cache once the cosmetics actually resolved, so a rate-limited scrape
  // doesn't get frozen in for the whole TTL.
  // ...and only when they came from THIS scrape. Caching a lastDeco fallback
  // would freeze stale cosmetics in for the full TTL and, worse, the cache-hit
  // branch would then report them as fresh.
  if (!decoStale && (deco.level || deco.bgWebm || deco.badgeName)) cache = { at: Date.now(), data: payload };
  return Response.json(payload);
}
