// ATLAS ARCADE — PlayStation 3 library. Sourced live from disc dumps in
// the PS3 games folder and booted through RPCS3. Firmware is already installed in
// the RPCS3 dev_flash, so unlike PS1 there is no BIOS gate here. Mirrors the
// PS1 route: nothing is fetched — this only lists and launches what's on disk.

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { gameBytes } from "@/lib/arcadeDisk";
import { EMUS, emuBlocked, launchResponse, isOlderPlayStationIso } from "@/lib/arcadeEmulators";

export const dynamic = "force-dynamic";

const GAMES_DIR = (process.env.ARCADE_PS3_GAMES ?? "C:\\Games\\PS3");
const ART_DIR = join(process.cwd(), "public", "arcade", "roms");

type Game = { id: string; name: string; art: string | null; system: "PS3"; file: string; /** The dump's own folder, for its size. */ folder?: string; /** Why it can't start, if it can't. */ blocked: string | null };

function cleanName(base: string): string {
  return base.replace(/\s*\([^)]*\)/g, "").replace(/\s*\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim() || base;
}
/** "Walking Dead, The - Season Two" → "The Walking Dead - Season Two". */
function theFirst(name: string): string {
  return name.replace(/^(.+?), (The|A|An)(?=$| - |: )/, "$2 $1");
}
function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function artFor(id: string): string | null {
  for (const ext of ["jpg", "png"]) {
    if (existsSync(join(ART_DIR, `${id}.${ext}`))) return `/arcade/roms/${id}.${ext}`;
  }
  return null;
}

// Box art with no download needed: every PS3 dump ships its own XMB icon at
// PS3_GAME\ICON0.PNG (two levels up from the EBOOT). If we haven't cached art
// for this title yet, copy that icon into the art cache so artFor picks it up —
// self-populating for any PS3 game already on disk, current or future.
function ensureArt(id: string, eboot: string): string | null {
  const cached = artFor(id);
  if (cached) return cached;
  const icon0 = join(dirname(dirname(eboot)), "ICON0.PNG");
  if (!existsSync(icon0)) return null;
  try {
    mkdirSync(ART_DIR, { recursive: true });
    copyFileSync(icon0, join(ART_DIR, `${id}.png`));
    return `/arcade/roms/${id}.png`;
  } catch { return null; }
}

// A PS3 dump boots from PS3_GAME\USRDIR\EBOOT.BIN. The rips here are often
// double-nested (Game\Game\PS3_GAME\...), so search a top-level game folder a
// few levels deep for that EBOOT — but only within this one games root.
function findEboot(dir: string, depth = 0): string | null {
  if (depth > 4) return null;
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return null; }
  for (const e of entries) {
    if (e.toUpperCase() === "EBOOT.BIN") return join(dir, e);
  }
  for (const e of entries) {
    const p = join(dir, e);
    try { if (statSync(p).isDirectory()) { const hit = findEboot(p, depth + 1); if (hit) return hit; } }
    catch { /* skip */ }
  }
  return null;
}

function scan(): Game[] {
  const games: Game[] = [];
  if (!existsSync(GAMES_DIR)) return games;
  let tops: string[];
  try { tops = readdirSync(GAMES_DIR); } catch { return games; }
  const seen = new Set<string>();
  for (const top of tops) {
    const p = join(GAMES_DIR, top);
    let st;
    try { st = statSync(p); } catch { continue; }
    // Decrypted folder dumps boot from a nested EBOOT.BIN; decrypted disc ISOs
    // boot straight from the .iso — RPCS3 handles both, so list both.
    if (st.isDirectory()) {
      const eboot = findEboot(p);
      if (!eboot) continue;   // still extracting, or not a bootable dump yet
      const name = cleanName(top);
      const id = slug(name);
      if (seen.has(id)) continue;
      seen.add(id);
      games.push({ id, name: theFirst(name), art: ensureArt(id, eboot), system: "PS3", file: eboot, folder: p, blocked: null });
    } else if (top.toLowerCase().endsWith(".iso")) {
      const name = cleanName(top.replace(/\.iso$/i, ""));
      const id = slug(name);
      if (seen.has(id)) continue;
      seen.add(id);
      games.push({ id, name: theFirst(name), art: artFor(id), system: "PS3", file: p,
        blocked: isOlderPlayStationIso(p) ? "This is a PS1 or PS2 disc, so it can't run as a PS3 game" : null });
    }
  }
  games.sort((a, b) => a.name.localeCompare(b.name));
  return games;
}

/** What the page gets: everything but the path on disk. */
// Its size, but not where it is.
const pub = ({ file, folder, ...g }: Game) => ({ ...g, bytes: gameBytes(file, folder) });

export function GET() {
  const missing = emuBlocked("rpcs3");
  return Response.json({ ok: true, problem: existsSync(GAMES_DIR) || !existsSync(EMUS.rpcs3.exe) ? null : "The PS3 games folder couldn't be found.", source: "rpcs3", games: scan().map((g) => ({ ...pub(g), blocked: missing ?? g.blocked })) });
}

export async function POST(req: Request) {
  let id = "", replace = false;
  try { const b = await req.json(); id = String(b?.id ?? "").trim(); replace = b?.replace === true; }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  if (!existsSync(EMUS.rpcs3.exe)) return Response.json({ ok: false, error: "RPCS3 is not installed on this PC" }, { status: 404 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  if (game.blocked) return Response.json({ ok: false, error: game.blocked }, { status: 409 });
  return launchResponse("rpcs3", ["--no-gui", game.file], game, replace);
}
