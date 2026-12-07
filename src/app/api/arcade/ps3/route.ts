// ATLAS ARCADE — PlayStation 3 library. Sourced live from disc dumps in
// the PS3 games folder and booted through RPCS3. Firmware is already installed in
// the RPCS3 dev_flash, so unlike PS1 there is no BIOS gate here. Mirrors the
// PS1 route: nothing is fetched — this only lists and launches what's on disk.

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const dynamic = "force-dynamic";

const GAMES_DIR = (process.env.ARCADE_PS3_GAMES ?? "C:\\Games\\PS3");
const RPCS3_EXE = (process.env.ARCADE_RPCS3_EXE ?? "C:\\Emulators\\RPCS3\\rpcs3.exe");
const RPCS3_PROC = "rpcs3";
const ART_DIR = join(process.cwd(), "public", "arcade", "roms");

type Game = { id: string; name: string; art: string | null; system: "PS3"; file: string };

function cleanName(base: string): string {
  return base.replace(/\s*\([^)]*\)/g, "").replace(/\s*\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim() || base;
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
      games.push({ id, name, art: ensureArt(id, eboot), system: "PS3", file: eboot });
    } else if (top.toLowerCase().endsWith(".iso")) {
      const name = cleanName(top.replace(/\.iso$/i, ""));
      const id = slug(name);
      if (seen.has(id)) continue;
      seen.add(id);
      games.push({ id, name, art: artFor(id), system: "PS3", file: p });
    }
  }
  games.sort((a, b) => a.name.localeCompare(b.name));
  return games;
}

// Same launch discipline as the Switch/PS1 routes: go through Start-Process (a
// direct spawn kills the emulator), a non-detached PowerShell that hands the
// emulator off as an independent session process, then AttachThreadInput to pull
// its window in front of Arcade. Kill any running RPCS3 first so a second boot never
// fights the first over the single config/HLE state.
function launch(file: string) {
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const args = ["--no-gui", file];
  const line = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
  const ps = `
$ErrorActionPreference='SilentlyContinue'
$existing = Get-Process ${q(RPCS3_PROC)} -ErrorAction SilentlyContinue
if ($existing) { $existing | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2000 }
Start-Process -FilePath ${q(RPCS3_EXE)} -ArgumentList ${q(line)}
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
 $p=Get-Process -Name '${RPCS3_PROC}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
 if($p){ $h=$p.MainWindowHandle; break }
 Start-Sleep -Milliseconds 250
}
if($h -ne [IntPtr]::Zero){
 for($j=0;$j -lt 10;$j++){
  $p=Get-Process -Name '${RPCS3_PROC}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if($p){ Force-Front $p.MainWindowHandle }
  Start-Sleep -Milliseconds 400
 }
}`;
  const scriptFile = join(tmpdir(), `arcade-ps3-launch-${process.pid}-${Date.now()}.ps1`);
  writeFileSync(scriptFile, `${ps}\nRemove-Item -LiteralPath '${scriptFile.replace(/'/g, "''")}' -Force -ErrorAction SilentlyContinue\n`, "utf8");
  spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptFile],
    { stdio: "ignore", windowsHide: true });
}

export function GET() {
  return Response.json({ ok: true, source: "rpcs3", games: scan() });
}

export async function POST(req: Request) {
  let id = "";
  try { id = String((await req.json())?.id ?? "").trim(); }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  if (!id) return Response.json({ ok: false, error: "no id" }, { status: 400 });

  if (!existsSync(RPCS3_EXE)) return Response.json({ ok: false, error: "RPCS3 is not installed on this PC" }, { status: 404 });

  const game = scan().find((g) => g.id.toLowerCase() === id.toLowerCase());
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 32)}` }, { status: 404 });

  try {
    launch(game.file);
    return Response.json({ ok: true, id: game.id, name: game.name });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error(`[arcade/ps3] boot ${game.id} failed:`, msg);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
}
