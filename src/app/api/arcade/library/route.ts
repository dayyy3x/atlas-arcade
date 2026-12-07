// ATLAS ARCADE — real installed-game library.
// Reads Steam's own on-disk state: libraryfolders.vdf for the library roots,
// then each steamapps/appmanifest_<appid>.acf for the installed titles
// (name, bytes on disk, last-played epoch). No API key, no network — this is
// the same data the Steam client renders from.
//
// Art comes off Steam's public CDN by appid (no auth):
//   library_600x900.jpg  portrait box art
//   library_hero.jpg     wide hero background
//   header.jpg           460x215 fallback
//   logo.png             transparent wordmark

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { freshness } from "@/lib/steamLocal";
const E_DRIVE = (process.env.ARCADE_CEMU_DRIVE ?? "C:");

export const dynamic = "force-dynamic";

const CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps";

function steamRoot(): string | null {
  // Steam records its own install path in the registry.
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], {
      encoding: "utf8", timeout: 4000,
    });
    const m = out.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (m) {
      const p = m[1].trim().replace(/\//g, "\\");
      if (existsSync(p)) return p;
    }
  } catch { /* fall through to the usual suspects */ }
  for (const c of ["C:\\Program Files (x86)\\Steam", E_DRIVE + "\\Steam", E_DRIVE + "\\steam"]) {
    if (existsSync(c)) return c;
  }
  return null;
}

/** Every library root Steam knows about (games often live off the install drive). */
function libraryRoots(root: string): string[] {
  const vdf = path.join(root, "steamapps", "libraryfolders.vdf");
  const roots = new Set<string>([root]);
  try {
    const txt = readFileSync(vdf, "utf8");
    for (const m of txt.matchAll(/"path"\s+"([^"]+)"/g)) {
      roots.add(m[1].replace(/\\\\/g, "\\"));
    }
  } catch { /* single-library install */ }
  return [...roots].filter((r) => existsSync(path.join(r, "steamapps")));
}

export interface ArcadeGame {
  appid: string;
  name: string;
  bytes: number;
  sizeGb: number;
  lastPlayed: number;      // unix seconds, 0 = never
  portrait: string;
  hero: string;
  header: string;
  logo: string;
}

export async function GET() {
  const root = steamRoot();
  if (!root) {
    return Response.json({ ok: false, error: "Steam install not found", games: [] }, { status: 200 });
  }

  const games: ArcadeGame[] = [];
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
        if (!appid || !name || seen.has(appid)) continue;
        // Skip Steam's own runtimes/redistributables — not games.
        if (/^(Steamworks|Steam Linux Runtime|Proton|SteamVR)/i.test(name)) continue;
        seen.add(appid);
        const bytes = Number(pick("SizeOnDisk")) || 0;
        games.push({
          appid, name, bytes,
          sizeGb: Math.round((bytes / 1024 ** 3) * 10) / 10,
          lastPlayed: Number(pick("LastPlayed")) || 0,
          portrait: `${CDN}/${appid}/library_600x900.jpg`,
          hero: `${CDN}/${appid}/library_hero.jpg`,
          header: `${CDN}/${appid}/header.jpg`,
          logo: `${CDN}/${appid}/logo.png`,
        });
      } catch { /* skip unreadable manifest */ }
    }
  }

  // Most recently played first — that's what the home screen leads with.
  games.sort((a, b) => b.lastPlayed - a.lastPlayed);

  const totalGb = Math.round(games.reduce((s, g) => s + g.bytes, 0) / 1024 ** 3);
  return Response.json({ ok: true, count: games.length, totalGb, games, ...freshness("disk") });
}
