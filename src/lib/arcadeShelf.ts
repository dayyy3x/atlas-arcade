// ATLAS ARCADE — what the player chose about their games, saved on this PC.
// One small JSON file, read fresh each time so two Arcade servers stay in step,
// and replaced in one move so a crash can't leave half a file.

import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { StoreItem } from "@/lib/arcadeStore";

const FILE = process.env.ARCADE_DATA_FILE || join(process.cwd(), ".arcade-library.json");
const HISTORY_MAX = 200;

export interface Played { key: string; name: string; platform: string; ok: boolean; error: string | null; at: number }

export interface Shelf {
  favorites: string[];
  hidden: string[];
  names: Record<string, string>;
  /** Newest first. */
  history: Played[];
  /** Newest first. Arcade's own list; it never touches the stores' wishlists. */
  wishlist: StoreItem[];
  /** Games kept off the profile screen. */
  offProfile: string[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function readShelf(): Shelf {
  let j: Partial<Shelf> = {};
  try { j = JSON.parse(readFileSync(FILE, "utf8")) ?? {}; }
  catch (e) {
    // No file yet is normal. A damaged one must not be silently replaced with an empty shelf.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("The saved game settings file couldn't be read");
  }
  return {
    favorites: strings(j.favorites),
    hidden: strings(j.hidden),
    names: Object.fromEntries(Object.entries(j.names ?? {}).filter(([, v]) => typeof v === "string")),
    history: Array.isArray(j.history) ? j.history : [],
    wishlist: Array.isArray(j.wishlist) ? j.wishlist : [],
    offProfile: strings(j.offProfile),
  };
}

function write(s: Shelf) {
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2), "utf8");
  renameSync(tmp, FILE);
}

/** Change the shelf and return the result. */
export function editShelf(change: (s: Shelf) => void): Shelf {
  const s = readShelf();
  change(s); write(s);
  return s;
}

/** Remember a launch. Never throws: a history problem must not affect the game. */
export function recordLaunch(p: Omit<Played, "at">) {
  try { editShelf((s) => { s.history = [{ ...p, at: Math.floor(Date.now() / 1000) }, ...s.history].slice(0, HISTORY_MAX); }); }
  catch (e) { console.error("[arcade/shelf] couldn't save history:", (e as Error).message); }
}
