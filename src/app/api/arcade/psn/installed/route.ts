// ATLAS ARCADE — which PS5 titles are actually DOWNLOADED on the console.
//
// PSN's API does not expose install state (see lib/psn.ts), so this is a set
// The player curates: the ids he marks live on disk and the PlayStation rail filters
// to them. Empty set = no claim made, so the rail shows the full library rather
// than pretending everything is uninstalled.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

const STORE = path.join(process.cwd(), ".psn-installed.json");

function read(): string[] {
  if (!existsSync(STORE)) return [];
  try {
    const j = JSON.parse(readFileSync(STORE, "utf8"));
    return Array.isArray(j?.ids) ? j.ids.map(String) : [];
  } catch { return []; }
}

export async function GET() {
  const ids = read();
  return Response.json({ ok: true, ids, filtering: ids.length > 0 });
}

/** { id, installed } toggles one title; { ids } replaces the whole set. */
export async function POST(req: Request) {
  let body: { id?: string; installed?: boolean; ids?: unknown };
  try { body = await req.json(); } catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }

  let ids = read();
  if (Array.isArray(body.ids)) {
    ids = body.ids.map(String);
  } else if (body.id) {
    const id = String(body.id);
    ids = body.installed === false ? ids.filter((x) => x !== id) : [...new Set([...ids, id])];
  } else {
    return Response.json({ ok: false, error: "send { id, installed } or { ids }" }, { status: 400 });
  }

  writeFileSync(STORE, JSON.stringify({ ids }, null, 2), "utf8");
  return Response.json({ ok: true, ids, filtering: ids.length > 0 });
}
