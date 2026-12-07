// ATLAS ARCADE — external (non-Steam) apps the launcher can hand off to.
//
// SECURITY: the client never sends a path. It sends an id from this fixed
// registry and the server resolves it to a vetted, existence-checked exe.
// Adding an app here is a deliberate code change, not a runtime input.

import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

export interface ExternalApp {
  id: string;
  name: string;
  blurb: string;
  /** Resolved on-disk exe, or null when not installed. */
  exe: string | null;
}

/** Known install locations, most-specific first. */
const CANDIDATES: Record<string, string[]> = {
  psremote: [
    "C:\\Program Files (x86)\\Sony\\PS Remote Play\\RemotePlay.exe",
    "C:\\Program Files\\Sony\\PS Remote Play\\RemotePlay.exe",
  ],
};

const META: Record<string, { name: string; blurb: string }> = {
  psremote: {
    name: "PS Remote Play",
    blurb: "Stream your PS5 to this PC. Opens in Sony's own window — quit it to come back here.",
  },
  psaccessories: {
    name: "PlayStation Accessories",
    blurb: "Sony's own PC app — DualSense firmware, button mapping and battery.",
  },
};

/**
 * Steam-style registry lookup: PS Remote Play records an InstallLocation under
 * the MSI uninstall keys. Checked before the hardcoded guesses so a non-standard
 * install still resolves.
 */
function fromUninstallKeys(displayNameMatch: RegExp, exeName: string): string | null {
  for (const hive of [
    "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
  ]) {
    try {
      const out = execFileSync("reg", ["query", hive, "/s", "/v", "InstallLocation"], {
        encoding: "utf8", timeout: 6000, maxBuffer: 8 * 1024 * 1024,
      });
      // Pair each key block's InstallLocation with its DisplayName is awkward via
      // `reg`; instead take every InstallLocation and test for the exe.
      for (const m of out.matchAll(/InstallLocation\s+REG_SZ\s+(.+)/g)) {
        const loc = m[1].trim();
        if (!loc) continue;
        const candidate = path.join(loc, exeName);
        if (existsSync(candidate)) return candidate;
      }
    } catch { /* hive unreadable — fall through to candidates */ }
  }
  void displayNameMatch;
  return null;
}

function resolve(id: string): string | null {
  if (id === "psremote") {
    const viaReg = fromUninstallKeys(/PS Remote Play/i, "RemotePlay.exe");
    if (viaReg) return viaReg;
  }
  if (id === "psaccessories") {
    const viaReg = fromUninstallKeys(/PlayStation.* Accessories/i, "PlayStationAccessories.exe");
    if (viaReg) return viaReg;
  }
  for (const c of CANDIDATES[id] ?? []) if (existsSync(c)) return c;
  return null;
}

export function listApps(): ExternalApp[] {
  return Object.keys(META).map((id) => ({
    id,
    name: META[id].name,
    blurb: META[id].blurb,
    exe: resolve(id),
  }));
}

export function resolveApp(id: string): ExternalApp | null {
  if (!Object.prototype.hasOwnProperty.call(META, id)) return null;
  return { id, name: META[id].name, blurb: META[id].blurb, exe: resolve(id) };
}
