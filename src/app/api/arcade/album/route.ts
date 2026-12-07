// ATLAS ARCADE — screenshot album for the Switch-tab dock's Album bubble.
// Lists the most recent captures from your screenshot folder and serves each
// one back through the same route (?shot=<name>). Read-only; scoped to that one
// folder, name is validated so it can't walk out of it.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";

export const dynamic = "force-dynamic";

const SHOTS = process.env.ARCADE_SCREENSHOTS || join(homedir(), "Pictures", "Screenshots");
const IMG = /\.(png|jpe?g|webp)$/i;

export function GET(req: Request) {
  const shot = new URL(req.url).searchParams.get("shot");

  if (shot) {
    if (!IMG.test(shot) || shot.includes("..") || shot.includes("/") || shot.includes("\\")) {
      return new Response("bad name", { status: 400 });
    }
    const p = join(SHOTS, shot);
    if (!existsSync(p)) return new Response("not found", { status: 404 });
    const buf = readFileSync(p);
    const ext = extname(shot).toLowerCase();
    const ct = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return new Response(buf, { headers: { "content-type": ct, "cache-control": "no-store" } });
  }

  let files: string[] = [];
  try { files = readdirSync(SHOTS).filter((f) => IMG.test(f) && !f.startsWith("_")); } catch { /* no folder yet */ }
  const items = files
    .map((f) => ({ name: f, ts: (() => { try { return statSync(join(SHOTS, f)).mtimeMs; } catch { return 0; } })() }))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 24)
    .map((x) => ({ name: x.name, url: `/api/arcade/album?shot=${encodeURIComponent(x.name)}`, ts: x.ts }));

  return Response.json({ ok: true, count: items.length, items });
}
