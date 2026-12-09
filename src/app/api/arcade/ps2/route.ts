// ATLAS ARCADE — PlayStation 2 library. Sourced live from local disc images in
// the PS2 games folder and booted through PCSX2 (pcsx2-qt). Mirrors the PS1 route:
// nothing is fetched — this only lists and launches what's already on disk.
//
// PCSX2 needs a PS2 BIOS (Sony ships none); one lives in PCSX2's BIOS folder.

import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gameBytes } from "@/lib/arcadeDisk";
import { EMUS, emuBlocked, launchResponse } from "@/lib/arcadeEmulators";

export const dynamic = "force-dynamic";

const DISC_EXT = new Set([".iso", ".chd", ".cso", ".bin", ".mdf", ".nrg", ".gz", ".cue"]);
const GAMES_DIR = (process.env.ARCADE_PS2_GAMES ?? "C:\\Games\\PS2");
const BIOS_DIR = (process.env.ARCADE_PS2_BIOS ?? "C:\\Emulators\\PCSX2\\bios");
const ART_DIR = join(process.cwd(), "public", "arcade", "ps2");

type Game = { id: string; name: string; art: string | null; file: string };

// Strip (region)(lang)/[tags] and normalise dot-separated dumps to a clean title.
function cleanName(base: string): string {
  return base
    .replace(/\s*\([^)]*\)/g, "").replace(/\s*\[[^\]]*\]/g, "")
    .replace(/[._]+/g, " ").replace(/\s+/g, " ").trim() || base;
}
function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function artFor(id: string): string | null {
  for (const ext of ["jpg", "png"]) {
    if (existsSync(join(ART_DIR, `${id}.${ext}`))) return `/arcade/ps2/${id}.${ext}`;
  }
  return null;
}

// Images sit either loose in GAMES_DIR or one per-title folder deep — walk one
// level, never deeper, to stay off a recursive scan.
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
  const blocked = emuBlocked("pcsx2") ?? (biosPresent() ? null : "Needs a BIOS from your own PS2");
  return Response.json({ ok: true, problem: existsSync(GAMES_DIR) || !existsSync(EMUS.pcsx2.exe) ? null : "The PS2 games folder couldn't be found.", source: "pcsx2", bios: biosPresent(), games: scan().map((g) => ({ ...pub(g), blocked })) });
}

export async function POST(req: Request) {
  let id = "", replace = false;
  try { const b = await req.json(); id = String(b?.id ?? "").trim(); replace = b?.replace === true; }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  if (!existsSync(EMUS.pcsx2.exe)) return Response.json({ ok: false, error: "PCSX2 is not installed on this PC" }, { status: 404 });
  if (!biosPresent()) return Response.json({ ok: false, error: "No PS2 BIOS in PCSX2's BIOS folder" }, { status: 409 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  return launchResponse("pcsx2", ["-batch", "-fullscreen", "--", game.file], game, replace);
}
