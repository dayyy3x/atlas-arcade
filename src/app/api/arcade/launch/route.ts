// ATLAS ARCADE — actually launch a game.
// Hands the appid to Steam's own protocol handler (steam://rungameid/<appid>),
// which is exactly what clicking Play in the Steam client does. Done server-side
// so the launcher doesn't depend on the browser prompting for a protocol handler.
//
// SECURITY: appid is the only input and it is hard-validated as digits-only
// before it ever reaches a command line. Anything else is rejected — never
// interpolate unvalidated input into a shell/protocol string.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { libraryRoots, steamRoot } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

// Steam keeps a per-game "Running" flag in the registry; it flips once the game starts.
const steamSaysRunning = (appid: string) => new Promise<boolean>((resolve) => {
  execFile("reg", ["query", `HKCU\\Software\\Valve\\Steam\\Apps\\${appid}`, "/v", "Running"], { timeout: 4000, windowsHide: true },
    (err, out) => resolve(!err && /Running\s+REG_DWORD\s+0x1\b/i.test(String(out))));
});

export async function POST(req: Request) {
  let appid = "";
  try {
    const body = await req.json();
    appid = String(body?.appid ?? "").trim();
  } catch {
    return Response.json({ ok: false, error: "bad json body" }, { status: 400 });
  }

  if (!/^\d{1,10}$/.test(appid)) {
    return Response.json({ ok: false, error: `invalid appid: ${appid.slice(0, 32)}` }, { status: 400 });
  }

  const root = steamRoot();
  if (!root) return Response.json({ ok: false, error: "Steam isn't installed on this PC" }, { status: 404 });
  if (!libraryRoots(root).some((r) => existsSync(join(r, "steamapps", `appmanifest_${appid}.acf`)))) {
    return Response.json({ ok: false, error: "That game isn't installed in Steam" }, { status: 404 });
  }

  const url = `steam://rungameid/${appid}`;
  const launched = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
    // `cmd /c start "" <url>` hands the URI to the registered handler (Steam).
    execFile("cmd", ["/c", "start", "", url], { timeout: 8000, windowsHide: true }, (err) => {
      if (err) resolve({ ok: false, error: err.message });
      else resolve({ ok: true });
    });
  });

  if (!launched.ok) {
    console.error(`[arcade/launch] ${url} failed:`, launched.error);
    return Response.json({ ok: false, appid, url, error: launched.error }, { status: 500 });
  }
  for (const end = Date.now() + 40_000; Date.now() < end;) {
    if (await steamSaysRunning(appid)) return Response.json({ ok: true, state: "running", appid });
    await new Promise((r) => setTimeout(r, 1000));
  }
  // Not a failure: Steam may be updating the game or asking a question.
  return Response.json({ ok: true, state: "unconfirmed", appid });
}
