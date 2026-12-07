// ATLAS ARCADE — Switch page library. Sourced live from the local emulators:
//   • Switch dumps  → Ryujinx (Config.json game_dirs), booted with Ryujinx.exe
//   • Wii U dumps   → Cemu (portable settings.xml GamePaths), booted with Cemu.exe -g
// Both consoles surface on this one page. No files are fetched or downloaded —
// this only lists and launches what's already on the player's disk.

import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const dynamic = "force-dynamic";

const SWITCH_EXT = new Set([".nsp", ".xci", ".nsz", ".xcz"]);
const WIIU_EXT = new Set([".wux", ".wud", ".wua", ".iso", ".rpx"]);

const RYUJINX_CONFIG = join(process.env.APPDATA ?? "", "Ryujinx", "Config.json");
const RYUJINX_EXE = (process.env.ARCADE_RYUJINX_EXE ?? "C:\\Emulators\\Ryujinx\\Ryujinx.exe");
const RYUJINX_FALLBACK_DIRS = [(process.env.ARCADE_SWITCH_GAMES ?? "C:\\Games\\Switch")];

// Built with join() so the production build's file tracer doesn't try to bundle these
// (it treated settings.xml as an asset and the build failed with EISDIR). Same paths.
const CEMU_DRIVE = (process.env.ARCADE_CEMU_DRIVE ?? "C:");
const CEMU_EXE = [CEMU_DRIVE, "Cemu", "Cemu.exe"].join("\\");
const CEMU_SETTINGS = [CEMU_DRIVE, "Cemu", "portable", "settings.xml"].join("\\");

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

// Launch + foreground in one PowerShell pass. Two hard-won rules here:
//   1) Go through Start-Process, not spawn(exe) — Ryujinx/Cemu die instantly
//      when they're the direct child of node's spawn.
//   2) Do NOT pass detached:true to that spawn — on this box a detached child
//      never runs at all (pid assigned, no error, nothing executes). A plain
//      (non-detached) spawn runs the PowerShell, and Start-Process hands the
//      emulator off as an independent session process that outlives it.
// The AttachThreadInput block then pulls the emulator window in front of Arcade
// (which owns the screen) — same trick the external-apps launcher uses.
function launch(exe: string, argv: string[], procName: string) {
  // Build ONE argument line, double-quoting any arg with spaces, and hand that
  // whole line to Start-Process. Quoting each path with real double quotes is
  // mandatory: without it Start-Process passes the bare path to the emulator,
  // which then splits it on spaces ("D:\...\Tomodachi Life ....nsp" → several
  // args → RYU-0004 / Cemu "Unable to launch"). PS single-quoting alone does
  // NOT survive the handoff to the child exe.
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const line = argv.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
  const start = line
    ? `Start-Process -FilePath ${q(exe)} -ArgumentList ${q(line)}`
    : `Start-Process -FilePath ${q(exe)}`;
  // Close any running instance of THIS emulator first. Ryujinx and Cemu are
  // effectively single-data-dir: launching a 2nd instance (e.g. clicking Mario
  // while Wind Waker is up) makes both deadlock on the shared portable/shader
  // data and neither game shows — that was "Mario won't launch". Killing first
  // means clicking a game always cleanly boots THAT game.
  // Foregrounding is the part that "loads but won't show". Every trick below is
  // load-bearing against a specific failure we've actually hit:
  //   • IsIconic + SW_RESTORE(9): the emulator opens MINIMIZED behind Arcade's
  //     fullscreen — SW_SHOW(5) leaves it minimized, so it never appears.
  //   • ALT-key nudge: Windows blocks SetForegroundWindow when the caller
  //     didn't receive the last input (Arcade owns focus). Injecting a synthetic
  //     ALT press/release clears the foreground-lock so the call is honored.
  //   • SetWindowPos TOPMOST→NOTOPMOST: hard-jumps the window above Arcade's
  //     fullscreen z-order, then drops always-on-top so it behaves normally.
  //   • Re-assert loop: Ryujinx boots to its game-LIST window first, then
  //     opens a SEPARATE render window (new handle) once shaders compile —
  //     big Zelda titles take 10-20s. A one-shot break grabs the list window
  //     and quits before the game window exists. We wait up to 45s for a
  //     window, then re-foreground for a few seconds to catch the swap.
  const ps = `
$ErrorActionPreference='SilentlyContinue'
$existing = Get-Process ${q(procName)} -ErrorAction SilentlyContinue
if ($existing) { $existing | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2500 }
${start}
Add-Type @"
using System;using System.Runtime.InteropServices;
public class Fg{
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);
 [DllImport("user32.dll")]public static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr pid);
 [DllImport("kernel32.dll")]public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]public static extern bool AttachThreadInput(uint a,uint b,bool c);
 [DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int cx,int cy,uint flags);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]public static extern void keybd_event(byte vk,byte scan,uint flags,IntPtr extra);
}
"@
function Force-Front($h){
 if([Fg]::IsIconic($h)){ [Fg]::ShowWindow($h,9)|Out-Null } else { [Fg]::ShowWindow($h,5)|Out-Null }
 $fg=[Fg]::GetForegroundWindow()
 $a=[Fg]::GetWindowThreadProcessId($fg,[IntPtr]::Zero)
 $b=[Fg]::GetCurrentThreadId()
 [Fg]::AttachThreadInput($a,$b,$true)|Out-Null
 [Fg]::keybd_event(0x12,0,0,[IntPtr]::Zero)
 [Fg]::keybd_event(0x12,0,2,[IntPtr]::Zero)
 [Fg]::BringWindowToTop($h)|Out-Null
 [Fg]::SetForegroundWindow($h)|Out-Null
 $flags=0x0001 -bor 0x0002 -bor 0x0040
 [Fg]::SetWindowPos($h,([IntPtr](-1)),0,0,0,0,$flags)|Out-Null
 [Fg]::SetWindowPos($h,([IntPtr](-2)),0,0,0,0,$flags)|Out-Null
 [Fg]::AttachThreadInput($a,$b,$false)|Out-Null
}
$h=[IntPtr]::Zero
for($i=0;$i -lt 180;$i++){
 $p=Get-Process -Name '${procName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
 if($p){ $h=$p.MainWindowHandle; break }
 Start-Sleep -Milliseconds 250
}
if($h -ne [IntPtr]::Zero){
 for($j=0;$j -lt 10;$j++){
  $p=Get-Process -Name '${procName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if($p){ Force-Front $p.MainWindowHandle }
  Start-Sleep -Milliseconds 400
 }
}`;
  // Run via a temp .ps1 file, NOT `powershell -Command "<ps>"`. Passing this
  // whole script (with its nested double-quoted "-g \"path\"" ArgumentList)
  // through -Command mangled the inner quotes, so the emulator never received
  // the game path and opened to its game-LIST instead of booting the title.
  // A -File script keeps the quoting literal, exactly like typing it in a shell.
  const file = join(tmpdir(), `arcade-emu-launch-${process.pid}-${Date.now()}.ps1`);
  writeFileSync(file, `${ps}\nRemove-Item -LiteralPath '${file.replace(/'/g, "''")}' -Force -ErrorAction SilentlyContinue\n`, "utf8");
  spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file],
    { stdio: "ignore", windowsHide: true });
}

export function GET() {
  return Response.json({ ok: true, source: "ryujinx+cemu", games: scan() });
}

export async function POST(req: Request) {
  let id = "";
  try { id = String((await req.json())?.id ?? "").trim(); }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  const [exe, args, proc] = game.platform === "wiiu"
    ? [CEMU_EXE, ["-g", game.file], "Cemu"]
    : [RYUJINX_EXE, [game.file], "Ryujinx"];

  if (!existsSync(exe)) {
    const emu = game.platform === "wiiu" ? "Cemu" : "Ryujinx";
    return Response.json({ ok: false, error: `${emu} is not installed on this PC` }, { status: 404 });
  }

  try {
    launch(exe, args, proc);
    return Response.json({ ok: true, id: game.id, name: game.name, platform: game.platform });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error(`[arcade/switch] boot ${game.id} failed:`, msg);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
}
