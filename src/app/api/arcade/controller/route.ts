// ATLAS ARCADE — DualSense battery, for the quick bar.
//
// The browser Gamepad API exposes no battery level, so this reads Windows'
// view of the device instead: PnP over Bluetooth reports a battery percentage,
// USB-wired ones report presence but no level (they're charging anyway).
//
// Absent controller and unknown level are DIFFERENT states and stay different —
// the bar should say "no controller" rather than draw an empty battery.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { freshness } from "@/lib/steamLocal";

const exec = promisify(execFile);
export const dynamic = "force-dynamic";

const TTL = 30_000;
let cache: { at: number; body: unknown } | null = null;

// DEVPKEY_Bluetooth_Battery — the only battery figure Windows surfaces here.
const PS = `
$out = @()
$devs = Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
  Where-Object { $_.FriendlyName -match 'DualSense|DualShock|Wireless Controller' }
foreach ($d in $devs) {
  $lvl = $null
  try {
    $p = Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction Stop
    if ($p.Data -ne $null) { $lvl = [int]$p.Data }
  } catch {}
  $out += [pscustomobject]@{
    name = $d.FriendlyName
    status = $d.Status
    bluetooth = ($d.InstanceId -like 'BTHENUM*' -or $d.InstanceId -like 'BTHLE*')
    battery = $lvl
  }
}
$out | ConvertTo-Json -Compress -Depth 3
`;

export async function GET() {
  if (cache && Date.now() - cache.at < TTL) {
    return Response.json({ ...(cache.body as object), ...freshness("disk", cache.at) });
  }
  try {
    const { stdout } = await exec(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", PS],
      { timeout: 15_000, maxBuffer: 1024 * 1024 },
    );
    const raw = stdout.trim();
    const parsed = raw ? JSON.parse(raw) : [];
    const list = (Array.isArray(parsed) ? parsed : [parsed]) as {
      name: string; status: string; bluetooth: boolean; battery: number | null;
    }[];
    const pad = list[0] ?? null;
    const body = {
      ok: true,
      connected: !!pad,
      name: pad?.name ?? null,
      // null = connected but Windows won't tell us. Not the same as 0%.
      battery: pad?.battery ?? null,
      wired: pad ? !pad.bluetooth : null,
    };
    cache = { at: Date.now(), body };
    return Response.json({ ...body, ...freshness("disk", cache.at) });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    return Response.json({ ok: false, connected: false, battery: null, error: msg }, { status: 500 });
  }
}
