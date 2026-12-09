// ATLAS ARCADE — PlayStation 1 library. Sourced live from local disc dumps in
// the PS1 games folder and booted through DuckStation. Mirrors the Switch route: no
// files are fetched — this only lists and launches what's already on disk.
//
// DuckStation needs a PS1 BIOS (Sony ships none). Drop e.g. scph5501.bin into
// the PS1 BIOS folder and point DuckStation at it, or games boot to a black screen.

import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gameBytes } from "@/lib/arcadeDisk";
import { EMUS, emuBlocked, launchResponse } from "@/lib/arcadeEmulators";

export const dynamic = "force-dynamic";

// .cue is canonical for bin/cue rips; the rest are single-file disc images.
const DISC_EXT = new Set([".cue", ".chd", ".pbp", ".iso", ".img", ".m3u"]);
const GAMES_DIR = (process.env.ARCADE_PS1_GAMES ?? "C:\\Games\\PS1");
const BIOS_DIR = (process.env.ARCADE_PS1_BIOS ?? "C:\\Emulators\\PS1\\bios");
const ART_DIR = join(process.cwd(), "public", "arcade", "ps1");

type Game = { id: string; name: string; art: string | null; file: string };

// Strip (region)(lang) and [SLUS-xxxxx] tags to a clean shelf title.
function cleanName(base: string): string {
  return base.replace(/\s*\([^)]*\)/g, "").replace(/\s*\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim() || base;
}
function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function artFor(id: string): string | null {
  for (const ext of ["jpg", "png"]) {
    if (existsSync(join(ART_DIR, `${id}.${ext}`))) return `/arcade/ps1/${id}.${ext}`;
  }
  return null;
}

// Games live either loose in GAMES_DIR or one subfolder deep (per-title folder),
// so walk one level down as well — but never deeper, to stay off a recursive scan.
function discFiles(): string[] {
  const out: string[] = [];
  const scanDir = (dir: string) => {
    let entries: string[];
    try { entries = readdirSync(dir); } catch { return; }
    for (const e of entries) {
      const dot = e.lastIndexOf(".");
      if (dot >= 0 && DISC_EXT.has(e.slice(dot).toLowerCase())) out.push(join(dir, e));
    }
  };
  if (!existsSync(GAMES_DIR)) return out;
  scanDir(GAMES_DIR);
  for (const e of readdirSync(GAMES_DIR)) {
    const p = join(GAMES_DIR, e);
    try { if (statSync(p).isDirectory()) scanDir(p); } catch { /* skip */ }
  }
  return out;
}

function scan(): Game[] {
  const seen = new Set<string>();
  const games: Game[] = [];
  for (const file of discFiles()) {
    const name = cleanName(file.slice(file.lastIndexOf("\\") + 1).replace(/\.[^.]+$/, ""));
    const id = slug(name);
    if (seen.has(id)) continue;
    seen.add(id);
    games.push({ id, name, art: artFor(id), file });
  }
  games.sort((a, b) => a.name.localeCompare(b.name));
  return games;
}

function biosPresent(): boolean {
  try { return readdirSync(BIOS_DIR).some((f) => /\.(bin|rom)$/i.test(f)); }
  catch { return false; }
}

/** What the page gets: everything but the path on disk. */
// Its size, but not where it is.
const pub = ({ file, ...g }: Game) => ({ ...g, bytes: gameBytes(file) });

export function GET() {
  const blocked = emuBlocked("duckstation") ?? (biosPresent() ? null : "Needs a BIOS from your own PS1");
  return Response.json({ ok: true, problem: existsSync(GAMES_DIR) || !existsSync(EMUS.duckstation.exe) ? null : "The PS1 games folder couldn't be found.", source: "duckstation", bios: biosPresent(), games: scan().map((g) => ({ ...pub(g), blocked })) });
}

export async function POST(req: Request) {
  let id = "", replace = false;
  try { const b = await req.json(); id = String(b?.id ?? "").trim(); replace = b?.replace === true; }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  if (!existsSync(EMUS.duckstation.exe)) return Response.json({ ok: false, error: "DuckStation is not installed on this PC" }, { status: 404 });
  // PS1 can't emulate without a BIOS. DuckStation is pointed at the PS1 BIOS folder; drop
  // a PS1 BIOS you own (e.g. scph5501.bin) there and it boots. Block with a clear
  // message rather than flash DuckStation and have it exit on no BIOS.
  if (!biosPresent()) return Response.json({ ok: false, error: "Add a PS1 BIOS (e.g. scph5501.bin) to the PS1 BIOS folder — DuckStation can't run PS1 games without one" }, { status: 409 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  return launchResponse("duckstation", ["-batch", "-fullscreen", game.file], game, replace);
}
