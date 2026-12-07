// ATLAS ARCADE — a Steam game's pictures, from the Steam client on this PC.
//
// Newer games keep their art at addresses that can't be worked out from the game's
// number, so asking Steam's servers for "header.jpg" finds nothing. The client has
// already downloaded the right files. Anything it doesn't have still comes from Steam.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { steamRoot } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

// Newest name first. `blur` is Steam's own tiny blurred version of the wide picture.
const KINDS: Record<string, { files: string[]; cdn: string }> = {
  header: { files: ["library_header.jpg", "header.jpg"], cdn: "header.jpg" },
  hero: { files: ["library_hero.jpg"], cdn: "library_hero.jpg" },
  portrait: { files: ["library_capsule.jpg", "library_600x900.jpg"], cdn: "library_600x900.jpg" },
  logo: { files: ["logo.png"], cdn: "logo.png" },
  blur: { files: ["library_hero_blur.jpg", "library_hero.jpg", "library_header.jpg", "header.jpg"], cdn: "library_hero.jpg" },
};

function find(dir: string, files: string[]): string | null {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const f of files) {
    if (entries.some((e) => e.isFile() && e.name === f)) return join(dir, f);
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      try { if (readdirSync(join(dir, e.name)).includes(f)) return join(dir, e.name, f); } catch { /* unreadable folder */ }
    }
  }
  return null;
}

export function GET(req: Request) {
  const q = new URL(req.url).searchParams, app = q.get("app") ?? "", kindName = q.get("kind") ?? "";
  if (!/^\d{1,10}$/.test(app) || !Object.hasOwn(KINDS, kindName)) return new Response("not found", { status: 404 });
  const kind = KINDS[kindName], root = steamRoot();
  const file = root ? find(join(root, "appcache", "librarycache", app), kind.files) : null;
  if (file) {
    try {
      return new Response(new Uint8Array(readFileSync(file)), { headers: { "content-type": file.endsWith(".png") ? "image/png" : "image/jpeg", "cache-control": "private, max-age=86400" } });
    } catch { /* being replaced by Steam: use the web copy */ }
  }
  return new Response(null, { status: 302, headers: { location: `https://cdn.cloudflare.steamstatic.com/steam/apps/${app}/${kind.cdn}`, "cache-control": "private, max-age=3600" } });
}
