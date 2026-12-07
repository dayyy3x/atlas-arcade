// ATLAS ARCADE — read and change what the player chose about their games.

import { editShelf, readShelf, type Shelf } from "@/lib/arcadeShelf";

export const dynamic = "force-dynamic";

const KEY = /^(steam|xbox|switch|ps1|ps2|ps3|psn):[A-Za-z0-9_.-]{1,160}$/;
const put = (list: string[], key: string, on: boolean) => [...list.filter((k) => k !== key), ...(on ? [key] : [])];
const fail = (e: unknown) => Response.json({ ok: false, error: (e as Error)?.message || "Couldn't save that" }, { status: 500 });

export function GET() {
  try { return Response.json({ ok: true, ...readShelf() }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  let b: { op?: unknown; key?: unknown; on?: unknown; name?: unknown };
  try { b = (await req.json()) ?? {}; } catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  const key = String(b.key ?? ""), on = b.on === true;
  const ops: Record<string, (s: Shelf) => void> = {
    favorite: (s) => { s.favorites = put(s.favorites, key, on); },
    hide: (s) => { s.hidden = put(s.hidden, key, on); },
    rename: (s) => {
      const name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
      if (name) s.names[key] = name; else delete s.names[key];
    },
    "clear-history": (s) => { s.history = []; },
  };
  const op = String(b.op ?? "");
  if (!Object.hasOwn(ops, op)) return Response.json({ ok: false, error: "unknown change" }, { status: 400 });
  if (op !== "clear-history" && !KEY.test(key)) return Response.json({ ok: false, error: "unknown game" }, { status: 400 });
  try { return Response.json({ ok: true, ...editShelf(ops[op]) }); }
  catch (e) { return fail(e); }
}
