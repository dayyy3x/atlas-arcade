// ATLAS ARCADE — system power actions for the Switch-tab dock's Power bubble.
// Runs a short PowerShell: displays-off broadcasts SC_MONITORPOWER (same call
// the "turn monitors off" flow uses), sleep suspends the PC. Fire-and-forget.

import { spawn } from "node:child_process";

export const dynamic = "force-dynamic";

function run(ps: string) {
  spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { stdio: "ignore", windowsHide: true });
}

export async function POST(req: Request) {
  let action = "";
  try { action = String((await req.json())?.action ?? "").trim(); }
  catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }

  if (action === "displays-off") {
    run(`Add-Type -Name Mon -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern int SendMessage(int hWnd, int hMsg, int wParam, int lParam);'; [W.Mon]::SendMessage(0xFFFF,0x0112,0xF170,2) | Out-Null`);
    return Response.json({ ok: true, action });
  }
  if (action === "sleep") {
    run(`Add-Type -Name P -Namespace W -MemberDefinition '[DllImport("PowrProf.dll", SetLastError=true)] public static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);'; [W.P]::SetSuspendState($false,$false,$false) | Out-Null`);
    return Response.json({ ok: true, action });
  }
  return Response.json({ ok: false, error: `unknown action: ${action.slice(0, 24)}` }, { status: 400 });
}
