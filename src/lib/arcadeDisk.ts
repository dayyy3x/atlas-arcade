// ATLAS ARCADE — how much space an emulated game takes on this PC.
//
// A game can be one file, a .cue sheet with its tracks beside it, or a whole folder
// (PS3 dumps, Wii U games). Folders take a moment to add up, so answers are kept a while.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";

const KEEP_MS = 10 * 60_000;
const known = new Map<string, { at: number; bytes: number }>();

const fileBytes = (p: string) => { try { return statSync(p).size; } catch { return 0; } };

function folderBytes(dir: string, depth = 0): number {
  if (depth > 12) return 0;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  let n = 0;
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) n += folderBytes(p, depth + 1);
    else if (e.isFile()) n += fileBytes(p);
  }
  return n;
}

/** Bytes on disk for a game, given the file it starts from and, for dumps, its folder. */
export function gameBytes(file: string, folder?: string): number {
  const key = folder ?? file, hit = known.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.bytes;
  const ext = extname(file).toLowerCase();
  let bytes: number;
  if (folder) bytes = folderBytes(folder);
  // A Wii U game starts from code/<name>.rpx inside its own folder.
  else if (ext === ".rpx") bytes = folderBytes(dirname(dirname(file)));
  else if (ext === ".cue") {
    bytes = fileBytes(file);
    try {
      for (const m of readFileSync(file, "utf8").matchAll(/^\s*FILE\s+"([^"]+)"/gim)) bytes += fileBytes(join(dirname(file), basename(m[1])));
    } catch { /* unreadable sheet: count it alone */ }
  } else bytes = fileBytes(file);
  known.set(key, { at: Date.now(), bytes });
  return bytes;
}
