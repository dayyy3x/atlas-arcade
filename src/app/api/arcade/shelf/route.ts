// ATLAS ARCADE — read and change what the player chose about their games.

import { editShelf, readShelf, type Shelf } from "@/lib/arcadeShelf";
import type { Platform, StoreItem } from "@/lib/arcadeStore";

export const dynamic = "force-dynamic";

const KEY = /^(steam|xbox|switch|ps1|ps2|ps3|psn):[A-Za-z0-9_.-]{1,160}$/;
const WISH_MAX = 300;

/** Keep only what a wishlist needs, and only links that go to the real stores. Prices change, so none are saved. */
function wishItem(v: unknown): StoreItem | null {
  const x = (v ?? {}) as Record<string, unknown>;
  const id = String(x.id ?? ""), name = String(x.name ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const m = id.match(/^(steam:\d{1,10}|xbox:[A-Z0-9]{8,16}|psn:[A-Za-z0-9_-]{4,60})$/i);
  if (!m || !name) return null;
  const kind = id.split(":")[0].toLowerCase(), raw = id.slice(kind.length + 1);
  const platform: Platform = kind === "psn" ? "playstation" : (kind as Platform);
  const url = platform === "steam" ? `https://store.steampowered.com/app/${raw}`
    : platform === "xbox" ? `https://www.microsoft.com/store/productId/${raw}`
      : `https://store.playstation.com/en-us/${raw.startsWith("concept-") ? `concept/${raw.slice(8)}` : `product/${raw}`}`;
  const art = String(x.art ?? "");
  return { id, platform, name, art: /^https:\/\/[^\s"'()\\]{4,600}$/.test(art) ? art : "", price: "", url };
}

const put = (list: string[], key: string, on: boolean) => [...list.filter((k) => k !== key), ...(on ? [key] : [])];
const fail = (e: unknown) => Response.json({ ok: false, error: (e as Error)?.message || "Couldn't save that" }, { status: 500 });

export function GET() {
  try { return Response.json({ ok: true, ...readShelf() }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  let b: { op?: unknown; key?: unknown; on?: unknown; name?: unknown; item?: unknown };
  try { b = (await req.json()) ?? {}; } catch { return Response.json({ ok: false, error: "bad json body" }, { status: 400 }); }
  const key = String(b.key ?? ""), on = b.on === true;
  const wish = wishItem(b.item);
  const ops: Record<string, (s: Shelf) => void> = {
    wish: (s) => { if (wish) s.wishlist = [...(on ? [wish] : []), ...s.wishlist.filter((w) => w.id !== wish.id)].slice(0, WISH_MAX); },
    favorite: (s) => { s.favorites = put(s.favorites, key, on); },
    "off-profile": (s) => { s.offProfile = put(s.offProfile, key, on); },
    hide: (s) => { s.hidden = put(s.hidden, key, on); },
    rename: (s) => {
      const name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
      if (name) s.names[key] = name; else delete s.names[key];
    },
    "clear-history": (s) => { s.history = []; },
  };
  const op = String(b.op ?? "");
  if (!Object.hasOwn(ops, op)) return Response.json({ ok: false, error: "unknown change" }, { status: 400 });
  if (op === "wish" ? !wish : op !== "clear-history" && !KEY.test(key)) return Response.json({ ok: false, error: "unknown game" }, { status: 400 });
  try { return Response.json({ ok: true, ...editShelf(ops[op]) }); }
  catch (e) { return fail(e); }
}
