// ATLAS ARCADE — PlayStation 2 library. Sourced live from local disc images in
// the PS2 games folder and booted through PCSX2 (pcsx2-qt). Mirrors the PS1 route:
// nothing is fetched — this only lists and launches what's already on disk.
//
// PCSX2 needs a PS2 BIOS (Sony ships none); one lives in PCSX2's BIOS folder.

import { spawn } from "node:child_process";
import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const dynamic = "force-dynamic";

const DISC_EXT = new Set([".iso", ".chd", ".cso", ".bin", ".mdf", ".nrg", ".gz", ".cue"]);
const GAMES_DIR = (process.env.ARCADE_PS2_GAMES ?? "C:\\Games\\PS2");
const PCSX2_EXE = (process.env.ARCADE_PCSX2_EXE ?? "C:\\Emulators\\PCSX2\\pcsx2-qt.exe");
const PCSX2_PROC = "pcsx2-qt";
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

// Same launch discipline as the PS1/Switch routes: Start-Process (not a direct
// spawn the emulator dies under), kill any running instance first so a second
// boot doesn't deadlock, then AttachThreadInput to pull the game window in front.
function launch(exe: string, file: string) {
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const args = ["-batch", "-fullscreen", "--", file];
  const line = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
  const ps = `
$ErrorActionPreference='SilentlyContinue'
$existing = Get-Process ${q(PCSX2_PROC)} -ErrorAction SilentlyContinue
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
 $p=Get-Process -Name '${PCSX2_PROC}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
 if($p){ $h=$p.MainWindowHandle; break }
 Start-Sleep -Milliseconds 250
}
if($h -ne [IntPtr]::Zero){
 for($j=0;$j -lt 10;$j++){
  $p=Get-Process -Name '${PCSX2_PROC}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if($p){ Force-Front $p.MainWindowHandle }
  Start-Sleep -Milliseconds 400
 }
}`;
  const scriptFile = join(tmpdir(), `arcade-ps2-launch-${process.pid}-${Date.now()}.ps1`);
  writeFileSync(scriptFile, `${ps}\nRemove-Item -LiteralPath '${scriptFile.replace(/'/g, "''")}' -Force -ErrorAction SilentlyContinue\n`, "utf8");
  spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptFile],
    { stdio: "ignore", windowsHide: true });
}

export function GET() {
  return Response.json({ ok: true, source: "pcsx2", bios: biosPresent(), games: scan() });
}

export async function POST(req: Request) {
  let id = "";
  try { id = String((await req.json())?.id ?? "").trim(); }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  if (!existsSync(PCSX2_EXE)) return Response.json({ ok: false, error: "PCSX2 is not installed on this PC" }, { status: 404 });
  if (!biosPresent()) return Response.json({ ok: false, error: "No PS2 BIOS in PCSX2's BIOS folder" }, { status: 409 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  try {
    launch(PCSX2_EXE, game.file);
    return Response.json({ ok: true, id: game.id, name: game.name });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error(`[arcade/ps2] boot ${game.id} failed:`, msg);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
}
