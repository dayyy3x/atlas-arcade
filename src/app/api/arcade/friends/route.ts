// ATLAS ARCADE — real Steam friends list.
// Steam's community friends page is PUBLIC for a public profile and needs no
// API key, so we read it directly and parse the friend blocks (steamid, persona,
// avatar, online/offline/in-game state, status line).
//
// Cached in-process for a minute so scrolling the home screen doesn't hammer
// Steam. If the profile is private or Steam is unreachable we return ok:false
// with an empty list rather than inventing friends.

import { execFile } from "node:child_process";
import { steamRoot, currentUser, freshness, faultInjected } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

export interface Friend {
  steamId: string;
  name: string;
  state: "online" | "offline" | "in-game";
  status: string;
  avatar: string;
  profileUrl: string;
}

let cache: { at: number; data: Friend[] } | null = null;
const TTL = 60_000;

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
   .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").trim();

function parseFriends(html: string): Friend[] {
  const out: Friend[] = [];
  // Each friend renders as: class="... friend_block_v2 persona <state>" ... data-steamid=...
  const chunks = html.split("friend_block_v2").slice(1);
  for (const c of chunks) {
    const steamId = c.match(/data-steamid="(\d+)"/)?.[1];
    if (!steamId) continue;
    const rawState = (c.match(/^\s*persona\s+([a-z-]+)/)?.[1] ?? "offline").toLowerCase();
    const state: Friend["state"] =
      rawState === "in-game" ? "in-game" : rawState === "online" ? "online" : "offline";
    const avatar = c.match(/<img src="([^"]+)"/)?.[1] ?? "";
    const nameRaw = c.match(/friend_block_content">([\s\S]*?)<br/)?.[1] ?? "";
    const name = decode(nameRaw.replace(/<[^>]*>/g, ""));
    const smallRaw = c.match(/friend_small_text">([\s\S]*?)<\/span>/)?.[1] ?? "";
    const status = decode(smallRaw.replace(/<[^>]*>/g, ""));
    if (!name) continue;
    out.push({
      steamId, name, state,
      status: status || (state === "online" ? "Online" : state === "in-game" ? "In game" : "Offline"),
      avatar,
      profileUrl: `https://steamcommunity.com/profiles/${steamId}`,
    });
  }
  // in-game first, then online, then offline
  const rank = (s: Friend["state"]) => (s === "in-game" ? 0 : s === "online" ? 1 : 2);
  out.sort((a, b) => rank(a.state) - rank(b.state) || a.name.localeCompare(b.name));
  return out;
}

export async function GET(req: Request) {
  const forceFail = faultInjected(req);
  if (!forceFail && cache && Date.now() - cache.at < TTL) {
    return Response.json({ ok: true, cached: true, count: cache.data.length, friends: cache.data, ...freshness("web", cache.at) });
  }

  const root = steamRoot();
  const u = root ? currentUser(root) : null;
  if (!u) return Response.json({ ok: false, error: "no signed-in Steam account", friends: [], ...freshness("web") });

  if (!/^\d{17}$/.test(u.steamId)) {
    return Response.json({ ok: false, error: "bad steamid", friends: [], ...freshness("web") });
  }

  try {
    // NOTE: Node's built-in fetch (undici) gets a hard 429 from
    // steamcommunity.com's friends page even with a browser User-Agent, while
    // curl on the same machine/IP gets 200 — Steam is rejecting the client
    // fingerprint, not the address. So shell out to curl. The URL is built
    // from the local SteamID (validated digits above), never user input.
    if (forceFail) throw new Error("forced fetch failure (__failFetch)");
    const html = await new Promise<string>((resolve, reject) => {
      execFile("curl", [
        "-s", "--compressed", "--max-time", "12",
        "-A", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        "-H", "Accept-Language: en-US,en;q=0.9",
        `https://steamcommunity.com/profiles/${u.steamId}/friends/`,
      ], { maxBuffer: 12 * 1024 * 1024, timeout: 15_000 }, (err, stdout) => {
        if (err) reject(err); else resolve(stdout);
      });
    });
    const friends = parseFriends(html);
    if (!friends.length) {
      // A 200 that parses to zero friends is nearly always Steam's throttle /
      // error page, not an empty friends list — treat it as a failed fetch.
      if (cache) return Response.json({ ok: true, cached: true, count: cache.data.length, friends: cache.data, ...freshness("web", cache.at, true) });
      return Response.json({ ok: false, error: "friends list is private or empty", friends: [], ...freshness("web", Date.now(), true) });
    }
    cache = { at: Date.now(), data: friends };
    return Response.json({ ok: true, cached: false, count: friends.length, friends, ...freshness("web") });
  } catch (e) {
    // Steam refused. Last-known-good is better than a blank panel, but the UI
    // has to be told it's looking at the past.
    if (cache) return Response.json({ ok: true, cached: true, count: cache.data.length, friends: cache.data, ...freshness("web", cache.at, true) });
    return Response.json({ ok: false, error: String((e as Error)?.message ?? e), friends: [], ...freshness("web", Date.now(), true) });
  }
}
