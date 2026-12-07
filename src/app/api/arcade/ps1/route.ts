// ATLAS ARCADE — PlayStation 1 library. Sourced live from local disc dumps in
// the PS1 games folder and booted through DuckStation. Mirrors the Switch route: no
// files are fetched — this only lists and launches what's already on disk.
//
// DuckStation needs a PS1 BIOS (Sony ships none). Drop e.g. scph5501.bin into
// the PS1 BIOS folder and point DuckStation at it, or games boot to a black screen.

import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const dynamic = "force-dynamic";

// .cue is canonical for bin/cue rips; the rest are single-file disc images.
const DISC_EXT = new Set([".cue", ".chd", ".pbp", ".iso", ".img", ".m3u"]);
const GAMES_DIR = (process.env.ARCADE_PS1_GAMES ?? "C:\\Games\\PS1");
const DUCK_EXE = join(
  process.env.LOCALAPPDATA ?? "",
  "Microsoft\\WinGet\\Packages\\Stenzek.DuckStation_Microsoft.Winget.Source_8wekyb3d8bbwe\\duckstation-qt-x64-ReleaseLTCG.exe",
);
const DUCK_PROC = "duckstation-qt-x64-ReleaseLTCG";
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

// Same launch discipline the Switch route documents: Start-Process (not a direct
// spawn, which the emulator dies under), a non-detached PowerShell that outlives
// into an independent session process, then AttachThreadInput to pull the game
// window in front of Arcade. Kill any running instance first so a second boot never
// deadlocks on DuckStation's single data dir.
function launch(exe: string, file: string) {
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const args = ["-batch", "-fullscreen", file];
  const line = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
  const ps = `
$ErrorActionPreference='SilentlyContinue'
$existing = Get-Process ${q(DUCK_PROC)} -ErrorAction SilentlyContinue
if ($existing) { $existing | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2000 }
Start-Process -FilePath ${q(exe)} -ArgumentList ${q(line)}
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
 $p=Get-Process -Name '${DUCK_PROC}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
 if($p){ $h=$p.MainWindowHandle; break }
 Start-Sleep -Milliseconds 250
}
if($h -ne [IntPtr]::Zero){
 for($j=0;$j -lt 10;$j++){
  $p=Get-Process -Name '${DUCK_PROC}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if($p){ Force-Front $p.MainWindowHandle }
  Start-Sleep -Milliseconds 400
 }
}`;
  const scriptFile = join(tmpdir(), `arcade-ps1-launch-${process.pid}-${Date.now()}.ps1`);
  writeFileSync(scriptFile, `${ps}\nRemove-Item -LiteralPath '${scriptFile.replace(/'/g, "''")}' -Force -ErrorAction SilentlyContinue\n`, "utf8");
  spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptFile],
    { stdio: "ignore", windowsHide: true });
}

export function GET() {
  return Response.json({ ok: true, source: "duckstation", bios: biosPresent(), games: scan() });
}

export async function POST(req: Request) {
  let id = "";
  try { id = String((await req.json())?.id ?? "").trim(); }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  if (!existsSync(DUCK_EXE)) return Response.json({ ok: false, error: "DuckStation is not installed on this PC" }, { status: 404 });
  // PS1 can't emulate without a BIOS. DuckStation is pointed at the PS1 BIOS folder; drop
  // a PS1 BIOS you own (e.g. scph5501.bin) there and it boots. Block with a clear
  // message rather than flash DuckStation and have it exit on no BIOS.
  if (!biosPresent()) return Response.json({ ok: false, error: "Add a PS1 BIOS (e.g. scph5501.bin) to the PS1 BIOS folder — DuckStation can't run PS1 games without one" }, { status: 409 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  try {
    launch(DUCK_EXE, game.file);
    return Response.json({ ok: true, id: game.id, name: game.name });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error(`[arcade/ps1] boot ${game.id} failed:`, msg);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
}
