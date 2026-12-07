// Local Xbox state readers — the Xbox tab's equivalent of steamLocal.ts.
//
// There is no keyless Xbox Live API: everything public needs an XSTS token, and
// getting one means an interactive Microsoft sign-in. But the Xbox PC app has
// already done that sign-in and writes what it fetched to disk — identity in
// the registry, and a SQLite key/value cache holding the account's profile,
// entitlements, played titles, achievements and the Store metadata for each.
// So this reads the app's own cache rather than inventing a library it can't
// see. Everything here is genuinely the player's account; nothing is seeded.

import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile, execFileSync } from "node:child_process";
import path from "node:path";
import Database from "better-sqlite3";

const PKG = "Microsoft.GamingApp_8wekyb3d8bbwe";
const DB = path.join(process.env.LOCALAPPDATA ?? "", "Packages", PKG, "LocalState", "AsyncCache.db");
// The app holds the db open; copy before reading so a query can never contend
// with it.
const COPY = join(tmpdir(), "atlas-arcade-xbox-cache.db");

export interface XboxMe {
  gamertag: string;
  base: string;
  suffix: string;
  xuid: string;
  gamerscore: number;
  gamerpic: string | null;
  friends: number;
  followers: number;
  gamePass: boolean;
  color: string;
}

export interface XboxGame {
  id: string;
  name: string;
  publisher: string | null;
  art: string | null;
  hero: string | null;
  pfn: string | null;
  titleId: string | null;
  minutes: number | null;
  owned: boolean;
  installed: boolean;
  achievements: { unlocked: number; total: number; score: number; scoreTotal: number } | null;
}

type Row = { key: string; value: string };
type Cached<T> = { type: number; data: T; lastFetchedMS?: number };

/** The app wraps most cached values in {type,data}; some scopes store them raw. */
const unwrap = <T>(v: unknown): T => (v && typeof v === "object" && "data" in (v as object) ? (v as Cached<T>).data : (v as T));

// InstallLocation must be non-empty: Windows keeps registrations for packages
// whose files are gone (MinecraftUWP is one here), and those report as
// installed while being unlaunchable.
const PFN_PS = [
  "-NoProfile", "-NonInteractive", "-Command",
  "Get-AppxPackage | Where-Object { -not $_.IsFramework -and $_.InstallLocation } | Select-Object -ExpandProperty PackageFamilyName",
];
const parsePfns = (out: string) => new Set(out.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean));

let pfnCache: { at: number; set: Set<string> } | null = null;
let pfnBusy = false;

/**
 * Get-AppxPackage takes a second or two, and this module is imported by a route
 * handler — running it synchronously stalls the whole server's event loop, which
 * is exactly what starved the Xbox tab's intro video of its first byte. So the
 * sync call happens ONCE to seed the cache, and every refresh after that runs in
 * the background while callers keep reading the previous answer.
 */
function installedPfns(): Set<string> {
  if (!pfnCache) {
    try {
      pfnCache = { at: Date.now(), set: parsePfns(execFileSync("powershell", PFN_PS, { encoding: "utf8", timeout: 20_000, windowsHide: true })) };
    } catch {
      pfnCache = { at: Date.now(), set: new Set() };
    }
    return pfnCache.set;
  }
  if (Date.now() - pfnCache.at > 5 * 60_000 && !pfnBusy) {
    pfnBusy = true;
    execFile("powershell", PFN_PS, { encoding: "utf8", timeout: 20_000, windowsHide: true }, (err, out) => {
      pfnBusy = false;
      if (!err && out.trim()) pfnCache = { at: Date.now(), set: parsePfns(out) };
      else if (pfnCache) pfnCache.at = Date.now();   // don't retry-storm a failing call
    });
  }
  return pfnCache.set;
}

/** Identity without opening the cache — survives the app being uninstalled. */
export function xboxIdentity(): { xuid: string; gamertag: string } | null {
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Software\\Microsoft\\XboxLive"], {
      encoding: "utf8", timeout: 4000, windowsHide: true,
    });
    const get = (name: string) => out.match(new RegExp(`${name}\\s+REG_SZ\\s+(.+)`))?.[1]?.trim() ?? "";
    const xuid = get("Xuid");
    return xuid ? { xuid, gamertag: get("UniqueModernGamertag") || get("Gamertag") } : null;
  } catch {
    return null;
  }
}

export interface XboxSnapshot {
  me: XboxMe | null;
  games: XboxGame[];
  /** When the Xbox app itself last wrote the cache — not when we read it. */
  cachedAt: number | null;
  error: string | null;
}

let snap: { at: number; mtime: number; value: XboxSnapshot } | null = null;

export function readXbox(): XboxSnapshot {
  const id = xboxIdentity();
  if (!existsSync(DB)) {
    return { me: null, games: [], cachedAt: null,
      error: id ? "the Xbox app is signed in but its cache is missing — open the app once" : "no Xbox account is signed in on this PC" };
  }

  const mtime = statSync(DB).mtimeMs;
  // Re-read only when the Xbox app has actually written since last time.
  if (snap && snap.mtime === mtime) return snap.value;

  try {
    mkdirSync(path.dirname(COPY), { recursive: true });
    copyFileSync(DB, COPY);
    const db = new Database(COPY, { readonly: true });
    try {
      const rows = db.prepare("select key, value from AsyncCache where scope = ?");
      const one = db.prepare("select value from AsyncCache where scope = ? and key = ?");
      const json = <T>(scope: string, key: string): T | null => {
        const r = one.get(scope, key) as { value: string } | undefined;
        if (!r) return null;
        try { return JSON.parse(r.value) as T; } catch { return null; }
      };

      const xuid = id?.xuid ?? ((rows.all("user_profile") as Row[])[0]?.key ?? "");
      const prof = xuid ? json<{
        gamertag: { base: string; suffix: string; uniqueGamertag: string };
        gamerscore: number; gamerpicUrl: string;
        detail?: Cached<{ friendCount: number; followerCount: number; hasGamePass: boolean }>;
        preferredColors?: Cached<{ primaryColor: string }>;
      }>("user_profile", xuid) : null;

      const me: XboxMe | null = prof ? {
        gamertag: prof.gamertag?.uniqueGamertag ?? id?.gamertag ?? "",
        base: prof.gamertag?.base ?? "",
        suffix: prof.gamertag?.suffix ?? "",
        xuid,
        gamerscore: prof.gamerscore ?? 0,
        gamerpic: prof.gamerpicUrl ?? null,
        friends: unwrap<{ friendCount: number }>(prof.detail)?.friendCount ?? 0,
        followers: unwrap<{ followerCount: number }>(prof.detail)?.followerCount ?? 0,
        gamePass: !!unwrap<{ hasGamePass: boolean }>(prof.detail)?.hasGamePass,
        color: unwrap<{ primaryColor: string }>(prof.preferredColors)?.primaryColor ?? "#107c10",
      } : null;

      // Two sources of "this is his": products he's entitled to, and titles the
      // achievement service has a record of him playing. The second is the more
      // interesting half — that's where the hours and gamerscore live.
      const ents = json<Record<string, { data?: { status?: string } }>>("entitlement_data", "default") ?? {};
      const owned = new Set(Object.entries(ents)
        .filter(([, e]) => (unwrap<{ status?: string }>(e)?.status ?? "Active") === "Active")
        .map(([pid]) => pid));

      const ach = rows.all("achievements") as Row[];
      const played = new Map<string, {
        name: string; art: string | null; minutes: number | null;
        achievements: XboxGame["achievements"];
      }>();
      for (const r of ach) {
        const m = r.key.match(/^titleInfo_\d+_(\d+)$/);
        if (!m) continue;
        const info = JSON.parse(r.value) as { name: string; displayImage: string };
        const list = json<{ gamerscore: number; isUnlocked: boolean }[]>("achievements", `achievements_${xuid}_${m[1]}`) ?? [];
        const stats = json<{ name: string; value?: string }[]>("achievements", `userStats_${xuid}_${m[1]}`) ?? [];
        const mins = stats.find((s) => s.name === "MinutesPlayed")?.value;
        played.set(m[1], {
          name: info.name,
          art: info.displayImage?.replace(/^http:/, "https:") ?? null,
          minutes: mins ? Number(mins) : null,
          achievements: list.length ? {
            unlocked: list.filter((a) => a.isUnlocked).length,
            total: list.length,
            score: list.filter((a) => a.isUnlocked).reduce((n, a) => n + (a.gamerscore ?? 0), 0),
            scoreTotal: list.reduce((n, a) => n + (a.gamerscore ?? 0), 0),
          } : null,
        });
      }

      // Played titles carry a title id; the Store metadata is keyed by product
      // id, so hop through the app's own alt-id index.
      const byProduct = new Map<string, string>();
      for (const [titleId] of played) {
        const pid = unwrap<string>(json<Cached<string>>("product_altid_titleid", titleId));
        if (pid) byProduct.set(pid, titleId);
      }

      const installed = installedPfns();

      const games: XboxGame[] = [];
      for (const pid of new Set([...byProduct.keys(), ...owned])) {
        const p = unwrap<{
          title: string; publisher: string; productKind: string;
          artwork?: { uri: string; purpose: string; width: number }[];
          alternateIds?: { idType: string; id: string }[];
        }>(json<Cached<unknown>>("product_summary", pid));
        const titleId = byProduct.get(pid) ?? null;
        const play = titleId ? played.get(titleId) : null;
        if (!p && !play) continue;
        // Consumables (currency packs, DLC points) aren't games — the console
        // doesn't put them on the home rail either. A PLAYED title still counts
        // even when its alt-id lands on an add-on product (Forza's title id
        // resolves to the Hot Wheels expansion), but then the product's own
        // package is the add-on's, not the game's, so it can't be launched.
        const isGame = !p || p.productKind === "GAME" || p.productKind === "APPLICATION";
        if (!isGame && !play) continue;

        const pick = (...purposes: string[]) => {
          for (const purpose of purposes) {
            const hit = (p?.artwork ?? []).filter((a) => a.purpose === purpose).sort((a, b) => b.width - a.width)[0];
            if (hit) return hit.uri.replace(/^http:/, "https:");
          }
          return null;
        };
        const pfn = isGame ? p?.alternateIds?.find((a) => a.idType === "PACKAGEFAMILYNAME")?.id ?? null : null;
        games.push({
          id: pid,
          name: play?.name ?? p?.title ?? pid,
          publisher: p?.publisher ?? null,
          art: (isGame ? pick("BOXART", "TILE", "LOGO") : play?.art) ?? play?.art ?? null,
          hero: pick("SUPERHEROART", "HERO", "FEATUREPROMOTIONALSQUAREART"),
          pfn,
          titleId,
          minutes: play?.minutes ?? null,
          owned: owned.has(pid),
          installed: !!pfn && installed.has(pfn.toLowerCase()),
          achievements: play?.achievements ?? null,
        });
      }

      // Played first, longest first — the console's "Recently played" ordering
      // is the closest thing this cache can honestly reproduce.
      games.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1) || Number(!!b.achievements) - Number(!!a.achievements) || a.name.localeCompare(b.name));

      const value: XboxSnapshot = { me, games, cachedAt: mtime, error: null };
      snap = { at: Date.now(), mtime, value };
      return value;
    } finally {
      db.close();
    }
  } catch (e) {
    return { me: null, games: [], cachedAt: null, error: String((e as Error)?.message ?? e) };
  }
}

export interface XboxAchievement {
  id: string;
  name: string;
  description: string;
  score: number;
  unlocked: boolean;
  secret: boolean;
  rarity: number | null;
  icon: string | null;
}

/** The focused title's actual achievement list — the console's own detail pane. */
export function readAchievements(titleId: string): XboxAchievement[] {
  const x = readXbox();          // ensures the copy on disk matches the live cache
  if (!x.me || !/^\d+$/.test(titleId)) return [];
  try {
    const db = new Database(COPY, { readonly: true });
    try {
      const r = db.prepare("select value from AsyncCache where scope = 'achievements' and key = ?")
        .get(`achievements_${x.me.xuid}_${titleId}`) as { value: string } | undefined;
      if (!r) return [];
      return (JSON.parse(r.value) as {
        id: string; name: string; gamerscore: number; isUnlocked: boolean; isSecret: boolean;
        description?: { locked: string; unlocked: string }; imageUrl?: string;
        rarity?: { currentPercentage: number };
      }[]).map((a) => ({
        id: String(a.id),
        name: a.name,
        // Secret achievements hide their text until unlocked — same as the console.
        description: (a.isUnlocked ? a.description?.unlocked : a.description?.locked) ?? "",
        score: a.gamerscore ?? 0,
        unlocked: !!a.isUnlocked,
        secret: !!a.isSecret,
        rarity: a.rarity?.currentPercentage ?? null,
        icon: a.imageUrl?.replace(/^http:/, "https:") ?? null,
      }));
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/** Resolve the launch target for an installed package: shell:AppsFolder\PFN!AppId */
export function xboxLaunchTarget(pfn: string): string | null {
  try {
    // 5.1's Get-AppxPackage has no -PackageFamilyName parameter — filter instead,
    // and swallow a manifest read that fails on a half-removed package.
    const out = execFileSync("powershell", [
      "-NoProfile", "-NonInteractive", "-Command",
      `$p = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq '${pfn.replace(/'/g, "")}' } | Select-Object -First 1;` +
      " if ($p) { try { (Get-AppxPackageManifest $p).Package.Applications.Application | Select-Object -First 1 -ExpandProperty Id } catch {} }",
    ], { encoding: "utf8", timeout: 20_000, windowsHide: true }).trim();
    return out ? `shell:AppsFolder\\${pfn}!${out}` : null;
  } catch {
    return null;
  }
}
