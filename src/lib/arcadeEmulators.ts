// ATLAS ARCADE — the one place emulators are started, watched and stopped.
//
// A launch only counts as a success once the emulator's own window says the game
// is running. "The process started" is not enough: Ryujinx, Cemu and RPCS3 all
// start fine and then show an error box when they can't open the game.
//
// SECURITY: callers pass an emulator id from the fixed registry below and a path
// the server found by scanning. Paths travel to PowerShell as environment
// variables, never spliced into the script text.

import { execFile, spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { recordLaunch } from "@/lib/arcadeShelf";

export type EmuId = "ryujinx" | "cemu" | "duckstation" | "pcsx2" | "rpcs3";

interface Emu {
  name: string;
  exe: string;
  /** Process name without .exe, as Get-Process wants it. */
  proc: string;
  /** Window title that proves the game itself is up. */
  running: (title: string) => boolean;
  /** Window title that means the emulator refused the game. */
  failed: RegExp;
  failMsg: string;
}

const E_DRIVE = (process.env.ARCADE_CEMU_DRIVE ?? "C:");
export const CEMU_HOME = [E_DRIVE, "Cemu"].join("\\");

export const EMUS: Record<EmuId, Emu> = {
  ryujinx: {
    name: "Ryujinx", exe: (process.env.ARCADE_RYUJINX_EXE ?? "C:\\Emulators\\Ryujinx\\Ryujinx.exe"), proc: "Ryujinx",
    running: (t) => /\([0-9A-F]{16}\)/i.test(t),       // "Ryujinx … - Game v1.0 (0100…)"
    failed: /^ryujinx.*error/i,
    failMsg: "Ryujinx couldn't open this game.",
  },
  cemu: {
    name: "Cemu", exe: [CEMU_HOME, "Cemu.exe"].join("\\"), proc: "Cemu",
    running: (t) => /TitleId:/i.test(t),
    failed: /^(cemu )?error$/i,
    failMsg: "Cemu couldn't open this game. The usual reason is a missing or wrong disc key.",
  },
  duckstation: {
    name: "DuckStation",
    exe: join(process.env.LOCALAPPDATA ?? "", "Microsoft\\WinGet\\Packages\\Stenzek.DuckStation_Microsoft.Winget.Source_8wekyb3d8bbwe\\duckstation-qt-x64-ReleaseLTCG.exe"),
    proc: "duckstation-qt-x64-ReleaseLTCG",
    running: (t) => !/^duckstation/i.test(t),
    failed: /error/i,
    failMsg: "DuckStation couldn't open this game.",
  },
  pcsx2: {
    name: "PCSX2", exe: (process.env.ARCADE_PCSX2_EXE ?? "C:\\Emulators\\PCSX2\\pcsx2-qt.exe"), proc: "pcsx2-qt",
    running: (t) => !/^pcsx2/i.test(t),
    failed: /error/i,
    failMsg: "PCSX2 couldn't open this game.",
  },
  rpcs3: {
    name: "RPCS3", exe: (process.env.ARCADE_RPCS3_EXE ?? "C:\\Emulators\\RPCS3\\rpcs3.exe"), proc: "rpcs3",
    running: (t) => /^FPS:/i.test(t),
    failed: /fatal error/i,
    failMsg: "RPCS3 couldn't open this game. The file may be damaged or not a PS3 disc.",
  },
};

/** Why nothing can start in this emulator right now, or null if it looks ready. */
export function emuBlocked(id: EmuId): string | null {
  if (!existsSync(EMUS[id].exe)) return `${EMUS[id].name} isn't installed`;
  if (id === "ryujinx" && !existsSync(join(process.env.APPDATA ?? "", "Ryujinx", "system", "prod.keys"))) return "Ryujinx needs keys from your own Switch";
  if (id === "cemu" && !existsSync([CEMU_HOME, "portable", "keys.txt"].join("\\"))) return "Cemu needs disc keys from your own games";
  return null;
}

export type LaunchResult =
  | { ok: true; state: "running" | "unconfirmed" }
  | { ok: false; code: "running" | "busy" | "failed"; error: string };

export interface LastLaunch { game: string; ok: boolean; error: string | null; at: number }

// On globalThis because each API route can get its own copy of this module.
const shared = globalThis as unknown as { __arcadeLaunch?: { busy: Set<EmuId>; last: Partial<Record<EmuId, LastLaunch>> } };
const state = (shared.__arcadeLaunch ??= { busy: new Set(), last: {} });
export const lastLaunch = (emu: EmuId): LastLaunch | null => state.last[emu] ?? null;

const WATCH_MS = 45_000;

const encode = (ps: string) => Buffer.from(ps, "utf16le").toString("base64");
const psArgs = (ps: string) => ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encode(ps)];

// Only processes running from OUR exe path, so a same-named program is never touched.
const FIND = `
$ProgressPreference='SilentlyContinue'
$ErrorActionPreference='SilentlyContinue'
function Mine { @(Get-Process -Name $env:ARCADE_PROC | Where-Object { $_.Path -eq $env:ARCADE_EXE }) }
`;

// Ask the window to close first so the emulator can save; force it only if it won't.
const STOP = `${FIND}
Mine | ForEach-Object { $_.CloseMainWindow() | Out-Null }
for($i=0;$i -lt 16 -and (Mine).Count;$i++){ Start-Sleep -Milliseconds 250 }
Mine | Stop-Process -Force
for($i=0;$i -lt 20 -and (Mine).Count;$i++){ Start-Sleep -Milliseconds 250 }
# The emulators share one data folder; give Windows a moment to release its locks.
Start-Sleep -Milliseconds 1500
[Console]::Out.WriteLine((Mine).Count)
`;

// Start-Process (not a direct spawn, which the emulators die under), then report
// every window title and keep pulling the newest window in front of the Arcade:
//   • SW_RESTORE, because emulators often open minimised behind a fullscreen page
//   • the ALT nudge, because Windows ignores SetForegroundWindow without recent input
//   • TOPMOST → NOTOPMOST, to jump the fullscreen z-order without staying on top
const START = `${FIND}
Add-Type @"
using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;
public class Fg{
 public delegate bool Cb(IntPtr h,IntPtr l);
 [DllImport("user32.dll")]static extern bool EnumWindows(Cb cb,IntPtr l);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll",EntryPoint="GetWindowThreadProcessId")]static extern uint ThreadOf(IntPtr h,IntPtr pid);
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr h,int c);
 [DllImport("user32.dll")]static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("kernel32.dll")]static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]static extern bool AttachThreadInput(uint a,uint b,bool c);
 [DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int cx,int cy,uint f);
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]static extern void keybd_event(byte vk,byte scan,uint f,IntPtr e);
 public static string[] Titles(int[] pids){
  var want=new HashSet<uint>(); foreach(var p in pids) want.Add((uint)p);
  var o=new List<string>();
  EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p); if(want.Contains(p)&&IsWindowVisible(h)){var s=new StringBuilder(400);GetWindowText(h,s,400);if(s.Length>0)o.Add(s.ToString());} return true;},IntPtr.Zero);
  return o.ToArray();
 }
 public static void Front(IntPtr h){
  ShowWindow(h,IsIconic(h)?9:5);
  uint a=ThreadOf(GetForegroundWindow(),IntPtr.Zero),b=GetCurrentThreadId();
  AttachThreadInput(a,b,true);
  keybd_event(0x12,0,0,IntPtr.Zero); keybd_event(0x12,0,2,IntPtr.Zero);
  BringWindowToTop(h); SetForegroundWindow(h);
  SetWindowPos(h,new IntPtr(-1),0,0,0,0,0x43); SetWindowPos(h,new IntPtr(-2),0,0,0,0,0x43);
  AttachThreadInput(a,b,false);
 }
}
"@
if($env:ARCADE_ARGS){ Start-Process -FilePath $env:ARCADE_EXE -ArgumentList $env:ARCADE_ARGS }
elseif(-not (Mine).Count){ Start-Process -FilePath $env:ARCADE_EXE }
$seen=@{}; $up=$false; $gone=0; $front=0; $last=[IntPtr]::Zero
$end=(Get-Date).AddMilliseconds(${WATCH_MS})
while((Get-Date) -lt $end){
 Start-Sleep -Milliseconds 400
 $m=Mine
 if(-not $m.Count){ if($up){ $gone++; if($gone -ge 3){ [Console]::Out.WriteLine('GONE'); break } }; continue }
 $up=$true; $gone=0
 foreach($t in [Fg]::Titles([int[]]($m | ForEach-Object { $_.Id }))){
  if(-not $seen[$t]){ $seen[$t]=$true; [Console]::Out.WriteLine('T ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))) }
 }
 $w=$m | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
 if($w){
  if(-not $seen['UP']){ $seen['UP']=$true; [Console]::Out.WriteLine('UP') }
  # A new window (the game's own, opened after the emulator's list) earns its own turns in front.
  if($w.MainWindowHandle -ne $last){ $last=$w.MainWindowHandle; $front=0 }
  if($front -lt 8){ [Fg]::Front($last); $front++ }
 }
}
if(-not $up){ [Console]::Out.WriteLine('GONE') }
`;

type Target = Pick<Emu, "exe" | "proc">;
const targetOf = (exe: string): Target => ({ exe, proc: basename(exe).replace(/\.exe$/i, "") });

function envFor(emu: Target, args = ""): NodeJS.ProcessEnv {
  return { ...process.env, ARCADE_EXE: emu.exe, ARCADE_PROC: emu.proc, ARCADE_ARGS: args };
}

function countRunning(t: Target): Promise<number> {
  return new Promise((resolve, reject) => {
    execFile("powershell", psArgs(`${FIND}\n[Console]::Out.WriteLine((Mine).Count)`),
      { env: envFor(t), timeout: 15_000, windowsHide: true },
      (err, out) => (err ? reject(err) : resolve(Number(String(out).trim()) || 0)));
  });
}
function stop(t: Target): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("powershell", psArgs(STOP), { env: envFor(t), timeout: 30_000, windowsHide: true },
      (err, out) => resolve(!err && Number(String(out).trim()) === 0));
  });
}
export const isRunning = async (id: EmuId) => (await countRunning(EMUS[id])) > 0;
/** Close this emulator. Resolves false if it is somehow still running. */
export const stopEmu = (id: EmuId) => stop(EMUS[id]);

/**
 * Open a normal app (or bring it forward if it's open) and wait for its window.
 * "starting" = the program is running but hasn't shown a window yet; Remote Play
 * can take most of a minute on a cold start, and that isn't a failure.
 */
export function openApp(exe: string): Promise<"open" | "starting" | "failed"> {
  return new Promise((resolve) => {
    let buf = "";
    const child = spawn("powershell", psArgs(START), { env: envFor(targetOf(exe)), stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    const settle = async () => {
      if (/^GONE/m.test(buf)) return resolve("failed");
      resolve((await countRunning(targetOf(exe)).catch(() => 0)) > 0 ? "starting" : "failed");
    };
    child.on("error", () => resolve("failed"));
    child.on("close", settle);   // the script itself stops watching after WATCH_MS
    child.stdout.on("data", (d) => { buf += String(d); if (/^(T |UP)/m.test(buf)) resolve("open"); });
  });
}

/** Close an app by its exact path. */
export async function closeApp(exe: string): Promise<{ ok: boolean; wasRunning: boolean }> {
  const t = targetOf(exe);
  const wasRunning = (await countRunning(t)) > 0;
  return { ok: !wasRunning || (await stop(t)), wasRunning };
}

/** Ryujinx shows its errors inside its main window, so its log is the only tell. */
function ryujinxError(since: number): string | null {
  const dir = join(dirname(EMUS.ryujinx.exe), "Logs");
  try {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (!f.endsWith(".log") || statSync(p).mtimeMs < since) continue;
      const log = readFileSync(p, "utf8");
      if (!/\|E\|.*CheckLaunchState/.test(log)) continue;
      return /header key is incorrect or missing/i.test(log)
        ? "Ryujinx couldn't decrypt this game: its keys are missing or don't match. Keys have to come from your own Switch."
        : EMUS.ryujinx.failMsg;
    }
  } catch { /* log not readable yet */ }
  return null;
}

function startAndWatch(id: EmuId, args: string[]): Promise<LaunchResult> {
  const emu = EMUS[id];
  // Every path with a space needs real double quotes or the emulator splits it.
  const line = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
  const since = Date.now() - 1000;
  return new Promise((resolve) => {
    let done = false, buf = "", alive = false;
    const finish = (r: LaunchResult) => {
      if (done) return;
      done = true; clearTimeout(timer); clearInterval(logs);
      resolve(r);
    };
    const fail = (error: string) => finish({ ok: false, code: "failed", error });
    // NOT detached: on this PC a detached child is given a pid and never runs.
    const child = spawn("powershell", psArgs(START), { env: envFor(emu, line), stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    const timer = setTimeout(
      () => (alive ? finish({ ok: true, state: "unconfirmed" }) : fail(`${emu.name} didn't open.`)),
      WATCH_MS + 3000,
    );
    const logs = setInterval(() => {
      if (id !== "ryujinx") return;
      const e = ryujinxError(since);
      if (e) fail(e);
    }, 1000);
    child.on("error", (e) => fail(`Couldn't start ${emu.name}: ${e.message}`));
    child.on("close", () => (alive ? finish({ ok: true, state: "unconfirmed" }) : fail(`${emu.name} didn't open.`)));
    child.stdout.on("data", (d) => {
      buf += String(d);
      const lines = buf.split(/\r?\n/); buf = lines.pop() ?? "";
      for (const l of lines) {
        if (l === "GONE") {
          fail(alive ? `${emu.name} closed before the game started.` : `${emu.name} didn't open.`);
        } else if (l.startsWith("T ")) {
          alive = true;
          const title = Buffer.from(l.slice(2), "base64").toString("utf8");
          if (emu.failed.test(title)) fail(emu.failMsg);
          else if (emu.running(title)) finish({ ok: true, state: "running" });
        }
      }
    });
  });
}

/**
 * Start a game and wait until it is really running, has failed, or 45s pass.
 * If the emulator is already open, nothing is touched unless `replace` is set:
 * closing it could lose someone's unsaved progress, so the player is asked first.
 */
export async function launchEmu(id: EmuId, args: string[], game: string, replace: boolean): Promise<LaunchResult> {
  const emu = EMUS[id];
  if (state.busy.has(id)) return { ok: false, code: "busy", error: `${emu.name} is still starting another game.` };
  state.busy.add(id);
  try {
    if (await isRunning(id)) {
      if (!replace) return { ok: false, code: "running", error: `${emu.name} is already open.` };
      if (!(await stopEmu(id))) return { ok: false, code: "failed", error: `${emu.name} wouldn't close. Close it yourself, then try again.` };
    }
    const r = await startAndWatch(id, args);
    // We opened it and no game is running in it, so clear it away: the next try starts clean.
    if (!r.ok) await stopEmu(id);
    state.last[id] = { game, ok: r.ok, error: r.ok ? null : r.error, at: Date.now() };
    return r;
  } catch (e) {
    const error = String((e as Error)?.message ?? e).slice(0, 200);
    console.error(`[arcade/${id}] launch failed:`, error);
    return { ok: false, code: "failed", error: `Couldn't check or start ${emu.name}.` };
  } finally {
    state.busy.delete(id);
  }
}

const PLATFORM: Record<EmuId, [prefix: string, label: string]> = {
  ryujinx: ["switch", "Switch"], cemu: ["switch", "Wii U"], duckstation: ["ps1", "PS1"], pcsx2: ["ps2", "PS2"], rpcs3: ["ps3", "PS3"],
};

/** Shared POST tail for the emulator routes. */
export async function launchResponse(id: EmuId, args: string[], game: { id: string; name: string }, replace: boolean): Promise<Response> {
  const r = await launchEmu(id, args, game.name, replace);
  // Only what we know: it ran, or it failed. "Already open" and "not sure yet" are neither.
  if (r.ok ? r.state === "running" : r.code === "failed") {
    const [prefix, platform] = PLATFORM[id];
    recordLaunch({ key: `${prefix}:${game.id}`, name: game.name, platform, ok: r.ok, error: r.ok ? null : r.error });
  }
  const status = r.ok ? 200 : r.code === "failed" ? 502 : 409;
  return Response.json({ ...r, id: game.id, name: game.name, emu: EMUS[id].name }, { status });
}

/** PS1/PS2 discs name their system "PLAYSTATION" in the ISO header; PS3 discs don't. */
export function isOlderPlayStationIso(file: string): boolean {
  if (!/\.iso$/i.test(file)) return false;
  let fd: number | null = null;
  try {
    fd = openSync(file, "r");
    const b = Buffer.alloc(32);
    readSync(fd, b, 0, 32, 16 * 2048 + 8);
    return b.toString("latin1").trim() === "PLAYSTATION";
  } catch { return false; }
  finally { if (fd !== null) closeSync(fd); }
}
