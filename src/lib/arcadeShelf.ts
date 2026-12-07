// ATLAS ARCADE — what the player chose about their games, saved on this PC.
// One small JSON file, read fresh each time so two Arcade servers stay in step,
// and replaced in one move so a crash can't leave half a file.

import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = process.env.ARCADE_DATA_FILE || join(process.cwd(), ".arcade-library.json");

export interface Shelf {
  favorites: string[];
  hidden: string[];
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
