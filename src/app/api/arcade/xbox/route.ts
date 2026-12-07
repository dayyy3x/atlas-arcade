// ATLAS ARCADE — Xbox tab feed.
//
// GET  → the signed-in account, its games, hours and achievement progress,
//        read out of the Xbox app's own on-disk cache (see lib/xboxLocal.ts).
// POST → launch one BY PRODUCT ID. Installed titles start through the shell's
//        AppsFolder; anything not installed opens its Store page instead of
//        pretending to launch.

import { execFile } from "node:child_process";
import { readAchievements, readXbox, xboxLaunchTarget } from "@/lib/xboxLocal";
import { freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const title = new URL(req.url).searchParams.get("title");
  if (title) {
    return Response.json({ ok: true, achievements: readAchievements(title), ...freshness("disk") });
  }

  const x = readXbox();
  return Response.json({
    ok: !x.error,
    me: x.me,
    games: x.games,
    error: x.error,
    // The Xbox app owns the refresh cadence, so age is measured from ITS last
    // write — a week-old cache must not read as fresh just because we just
    // opened the file.
    ...freshness("disk", x.cachedAt ?? Date.now()),
  });
}

export async function POST(req: Request) {
  let id = "";
  try {
    id = String((await req.json())?.id ?? "").trim();
  } catch {
    return Response.json({ ok: false, error: "bad json body" }, { status: 400 });
  }

  const game = readXbox().games.find((g) => g.id === id);
  if (!game) return Response.json({ ok: false, error: `unknown title: ${id.slice(0, 24)}` }, { status: 400 });

  const target = game.installed && game.pfn ? xboxLaunchTarget(game.pfn) : null;
  const uri = target ?? `ms-windows-store://pdp/?productId=${encodeURIComponent(game.id)}`;

  return new Promise<Response>((resolve) => {
    // explorer.exe is the only launcher that resolves shell: and ms-windows-store:
    // URIs. It exits 1 even on success, so treat the spawn itself as the result.
    execFile("explorer.exe", [uri], { timeout: 10_000, windowsHide: true }, (err) => {
      const failed = err && (err as NodeJS.ErrnoException).code === "ENOENT";
      resolve(Response.json(
        failed
          ? { ok: false, error: "explorer.exe could not be started" }
          : { ok: true, id: game.id, name: game.name, launched: !!target, store: !target },
        { status: failed ? 500 : 200 },
      ));
    });
  });
}
