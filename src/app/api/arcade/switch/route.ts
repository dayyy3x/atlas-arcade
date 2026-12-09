// ATLAS ARCADE — Switch page library. Sourced live from the local emulators:
//   • Switch dumps  → Ryujinx (Config.json game_dirs), booted with Ryujinx.exe
//   • Wii U dumps   → Cemu (portable settings.xml GamePaths), booted with Cemu.exe -g
// Both consoles surface on this one page. No files are fetched or downloaded —
// this only lists and launches what's already on the player's disk.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gameBytes } from "@/lib/arcadeDisk";
import { CEMU_HOME, EMUS, emuBlocked, launchResponse } from "@/lib/arcadeEmulators";

export const dynamic = "force-dynamic";

const SWITCH_EXT = new Set([".nsp", ".xci", ".nsz", ".xcz"]);
const WIIU_EXT = new Set([".wux", ".wud", ".wua", ".iso", ".rpx"]);

const RYUJINX_CONFIG = join(process.env.APPDATA ?? "", "Ryujinx", "Config.json");
const RYUJINX_FALLBACK_DIRS = [(process.env.ARCADE_SWITCH_GAMES ?? "C:\\Games\\Switch")];

const CEMU_SETTINGS = [CEMU_HOME, "portable", "settings.xml"].join("\\");

const ART_DIR = join(process.cwd(), "public", "arcade", "switch");

type Platform = "switch" | "wiiu";
type Game = { id: string; name: string; platform: Platform; art: string | null; file: string };

function ryujinxDirs(): string[] {
  try {
    const cfg = JSON.parse(readFileSync(RYUJINX_CONFIG, "utf8"));
    const dirs = [
      ...(Array.isArray(cfg.game_dirs) ? cfg.game_dirs : []),
      ...(Array.isArray(cfg.autoload_dirs) ? cfg.autoload_dirs : []),
    ].filter((d) => typeof d === "string" && d.length);
    return dirs.length ? dirs : RYUJINX_FALLBACK_DIRS;
  } catch {
    return RYUJINX_FALLBACK_DIRS;
  }
}

// Cemu's game paths live as <GamePaths><Entry>dir</Entry></GamePaths> in its
// settings.xml. Pull them with a plain match so we don't drag in an XML dep.
function cemuDirs(): string[] {
  // The production build pre-renders pages; reading this file then failed the build
  // (the build traces files it can read). Runtime is unaffected.
  if (process.env.NEXT_PHASE === "phase-production-build") return [];
  try {
    const xml = readFileSync(CEMU_SETTINGS, "utf8");
    return [...xml.matchAll(/<Entry>([^<]+)<\/Entry>/g)].map((m) => m[1].trim()).filter(Boolean);
  } catch {
    return [];
  }
}

// No-Intro / eShop filenames → a clean title. Strips (region)(lang) and [id]
// tags, and un-inverts "Legend of Zelda, The - X" → "The Legend of Zelda: X".
function cleanName(base: string): string {
  let n = base.replace(/\s*\([^)]*\)/g, "").replace(/\s*\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  const inv = n.match(/^(.+?),\s*(The|A|An)\s*-\s*(.+)$/i);
  if (inv) n = `${inv[2]} ${inv[1]}: ${inv[3]}`;
  else {
    const tail = n.match(/^(.+),\s*(The|A|An)$/i);
    if (tail) n = `${tail[2]} ${tail[1]}`;
  }
  return n || base;
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Art is cached under public/arcade/switch/<id>.(jpg|png); return the web path.
function artFor(id: string): string | null {
  for (const ext of ["jpg", "png"]) {
    if (existsSync(join(ART_DIR, `${id}.${ext}`))) return `/arcade/switch/${id}.${ext}`;
  }
  return null;
}

function scan(): Game[] {
  const seen = new Set<string>();
  const games: Game[] = [];

  const collect = (dirs: string[], platform: Platform, exts: Set<string>, idFrom: (file: string, name: string) => string) => {
    for (const dir of dirs) {
      if (!existsSync(dir)) continue;
      let entries: string[];
      try { entries = readdirSync(dir); } catch { continue; }
      for (const file of entries) {
        const dot = file.lastIndexOf(".");
        if (dot < 0 || !exts.has(file.slice(dot).toLowerCase())) continue;
        const base = file.slice(0, dot);
        const name = cleanName(base);
        const id = idFrom(base, name);
        const key = `${platform}:${id.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        games.push({ id, name, platform, art: artFor(id), file: join(dir, file) });
      }
    }
  };

  // Switch: prefer the 16-hex title id from the filename (keeps art keys stable).
  collect(ryujinxDirs(), "switch", SWITCH_EXT, (base, name) => {
    const m = base.match(/\[([0-9A-Fa-f]{16})\]/);
    return m ? m[1].toUpperCase() : slug(name);
  });
  // Wii U: no title id in the name, so key on a slug of the clean title.
  collect(cemuDirs(), "wiiu", WIIU_EXT, (_base, name) => slug(name));

  games.sort((a, b) => a.name.localeCompare(b.name));
  return games;
}

/** What the page gets: everything but the path on disk. */
// Its size, but not where it is.
const pub = ({ file, ...g }: Game) => ({ ...g, bytes: gameBytes(file) });

export function GET() {
  const gone = (dirs: string[], what: string) => (dirs.length && dirs.every((d) => existsSync(d)) ? null : `${what} games folder couldn't be found.`);
  const problem = [existsSync(EMUS.ryujinx.exe) ? gone(ryujinxDirs(), "A Switch") : null, existsSync(EMUS.cemu.exe) ? gone(cemuDirs(), "A Wii U") : null].filter(Boolean).join(" ") || null;
  const blocked = { switch: emuBlocked("ryujinx"), wiiu: emuBlocked("cemu") };
  return Response.json({ ok: true, problem, source: "ryujinx+cemu", games: scan().map((g) => ({ ...pub(g), blocked: blocked[g.platform] })) });
}

export async function POST(req: Request) {
  let id = "", replace = false;
  try { const b = await req.json(); id = String(b?.id ?? "").trim(); replace = b?.replace === true; }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  const emu = game.platform === "wiiu" ? "cemu" : "ryujinx";
  if (!existsSync(EMUS[emu].exe)) {
    return Response.json({ ok: false, error: `${EMUS[emu].name} is not installed on this PC` }, { status: 404 });
  }
  return launchResponse(emu, emu === "cemu" ? ["-g", game.file] : [game.file], game, replace);
}
