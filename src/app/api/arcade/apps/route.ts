// ATLAS ARCADE — external app handoff (PS Remote Play today).
//
// GET  → which known external apps are actually installed on this box.
// POST → launch one BY ID. The client never supplies a path; the id is looked
//        up in the server-side registry and the resolved exe must exist on disk.

import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { listApps, resolveApp } from "@/lib/externalApps";
import { freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

function isRunning(image: string): Promise<boolean> {
  return new Promise((res) => {
    execFile("tasklist", ["/FI", `IMAGENAME eq ${image}`, "/NH"], { timeout: 8000 }, (err, out) => {
      res(!err && String(out).toLowerCase().includes(image.toLowerCase()));
    });
  });
}

// These native apps run fullscreen-behind Arcade (which owns the screen), and PS
// Remote Play is single-instance — a second spawn dies and leaves the real
// window hidden, so a click looks like "nothing loaded". Pull its window to the
// front. AttachThreadInput defeats Windows' foreground lock (a standard trick); the loop waits for a freshly-spawned window.
function bringToFront(image: string) {
  const name = image.replace(/\.exe$/i, "");
  const ps = `
$ErrorActionPreference='SilentlyContinue'
Add-Type @"
using System;using System.Runtime.InteropServices;
public class Fg{
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);
 [DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]public static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,IntPtr pid);
 [DllImport("kernel32.dll")]public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]public static extern bool AttachThreadInput(uint a,uint b,bool c);
}
"@
for($i=0;$i -lt 20;$i++){
 $p=Get-Process -Name '${name}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
 if($p){
  $h=$p.MainWindowHandle
  if([Fg]::IsIconic($h)){[Fg]::ShowWindow($h,9)|Out-Null}else{[Fg]::ShowWindow($h,5)|Out-Null}
  $fg=[Fg]::GetForegroundWindow()
  $a=[Fg]::GetWindowThreadProcessId($fg,[IntPtr]::Zero)
  $b=[Fg]::GetCurrentThreadId()
  [Fg]::AttachThreadInput($a,$b,$true)|Out-Null
  [Fg]::BringWindowToTop($h)|Out-Null
  [Fg]::SetForegroundWindow($h)|Out-Null
  [Fg]::AttachThreadInput($a,$b,$false)|Out-Null
  break
 }
 Start-Sleep -Milliseconds 250
}`;
  try {
    const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps],
      { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
  } catch { /* best-effort — the launch itself already succeeded */ }
}

export async function GET() {
  const apps = listApps();
  return Response.json({
    ok: true,
    apps: apps.map((a) => ({ id: a.id, name: a.name, blurb: a.blurb, installed: !!a.exe })),
    ...freshness("disk"),
  });
}

export async function POST(req: Request) {
  let id = "";
  let action = "launch";
  try {
    const body = await req.json();
    id = String(body?.app ?? "").trim();
    action = String(body?.action ?? "launch").trim();
  } catch {
    return Response.json({ ok: false, error: "bad json body" }, { status: 400 });
  }

  const app = resolveApp(id);
  if (!app) return Response.json({ ok: false, error: `unknown app: ${id.slice(0, 32)}` }, { status: 400 });
  if (!app.exe || !existsSync(app.exe)) {
    return Response.json({ ok: false, error: `${app.name} is not installed on this PC` }, { status: 404 });
  }

  if (action === "quit") {
    // Kill by the resolved exe's own filename — never a name from the client.
    const image = basename(app.exe);
    return new Promise<Response>((resolve) => {
      execFile("taskkill", ["/IM", image, "/F"], { timeout: 10_000 }, (err, _out, stderr) => {
        // taskkill exits non-zero when nothing was running; that's not a failure
        // of ours, it just wasn't open.
        const notRunning = /not found|not running/i.test(String(stderr));
        resolve(Response.json(
          err && !notRunning
            ? { ok: false, error: String(stderr || err.message).trim().slice(0, 200) }
            : { ok: true, id: app.id, quit: true, wasRunning: !notRunning },
          { status: err && !notRunning ? 500 : 200 },
        ));
      });
    });
  }

  try {
    const image = basename(app.exe);
    // Single-instance apps (Remote Play) reject a duplicate spawn, so only start
    // one if it isn't already up — then foreground it either way, since Arcade owns
    // the screen and the window would otherwise open/stay behind us.
    const already = await isRunning(image);
    if (!already) {
      // Detached: the app owns its own window and must outlive this request.
      const child = spawn(app.exe, [], { detached: true, stdio: "ignore", windowsHide: false });
      child.unref();
    }
    bringToFront(image);
    return Response.json({ ok: true, id: app.id, name: app.name, exe: app.exe, reused: already });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error(`[arcade/apps] launch ${app.id} failed:`, msg);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
}
