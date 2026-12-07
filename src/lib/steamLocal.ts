// Local Steam state readers — shared by the arcade API routes.
// Everything here comes off disk (no API key, no auth): Steam records its own
// install path in the registry, its library roots in libraryfolders.vdf, and
// the signed-in accounts in config/loginusers.vdf.

import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
const E_DRIVE = (process.env.ARCADE_CEMU_DRIVE ?? "C:");

/**
 * Freshness contract carried by every arcade route's payload, so the UI can
 * tell "Steam says one friend is online" from "Steam told us to piss off and
 * this is 20 minutes old".
 *
 *   stale  — this is last-known-good served AFTER a failed/throttled fetch.
 *            Merely being inside a cache TTL is NOT stale; it's just cached.
 *   ageMs  — computed server-side so the UI never has to trust the browser clock.
 *   source — "disk" is re-read per request and effectively never stale;
 *            "web" is scraped/fetched and can degrade; "mixed" is both, and
 *            goes stale when its web half fails.
 */
export interface Freshness {
  fetchedAt: string;
  ageMs: number;
  stale: boolean;
  source: "disk" | "web" | "mixed";
}

export function freshness(source: Freshness["source"], at = Date.now(), stale = false): Freshness {
  return { fetchedAt: new Date(at).toISOString(), ageMs: Math.max(0, Date.now() - at), stale, source };
}

/**
 * Fault injector for the degraded paths. Steam can't be made to fail on demand
 * — the only "real" way to test the fallbacks is to hammer it until it throttles,
 * which has poisoned two debugging sessions already. So `?__failFetch=1` makes a
 * route behave as though the remote read failed, exercising the last-known-good
 * branch for real. Dev-only: it is dead code in a production build.
 */
export function faultInjected(req: Request): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return new URL(req.url).searchParams.get("__failFetch") === "1";
}

export function steamRoot(): string | null {
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], {
      encoding: "utf8", timeout: 4000,
    });
    const m = out.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (m) {
      const p = m[1].trim().replace(/\//g, "\\");
      if (existsSync(p)) return p;
    }
  } catch { /* fall through */ }
  for (const c of ["C:\\Program Files (x86)\\Steam", E_DRIVE + "\\Steam", E_DRIVE + "\\steam"]) {
    if (existsSync(c)) return c;
  }
  return null;
}

export function libraryRoots(root: string): string[] {
  // The registry path and the VDF paths differ in case/slashes for the SAME
  // drive (e.g. "e:/steam" vs "C:\\Steam"). Dedupe case-insensitively or every
  // manifest gets read twice and the feeds come back doubled.
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (p: string) => {
    const norm = p.replace(/\//g, "\\").replace(/\\+$/, "");
    const key = norm.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    if (existsSync(path.join(norm, "steamapps"))) out.push(norm);
  };
  add(root);
  try {
    const txt = readFileSync(path.join(root, "steamapps", "libraryfolders.vdf"), "utf8");
    for (const m of txt.matchAll(/"path"\s+"([^"]+)"/g)) add(m[1].replace(/\\\\/g, "\\"));
  } catch { /* single library */ }
  return out;
}

export interface SteamUser {
  steamId: string;
  accountName: string;
  persona: string;
  avatarPath: string | null;
}

/** The account Steam last signed in as (MostRecent=1), with its cached avatar. */
export function currentUser(root: string): SteamUser | null {
  let txt = "";
  try { txt = readFileSync(path.join(root, "config", "loginusers.vdf"), "utf8"); } catch { return null; }

  // Each user block: "<steamid64>" { ...fields... }
  const users: SteamUser[] = [];
  let mostRecent: SteamUser | null = null;
  const re = /"(\d{17})"\s*\{([\s\S]*?)\n\t\}/g;
  for (const m of txt.matchAll(re)) {
    const steamId = m[1];
    const body = m[2];
    const f = (k: string) => body.match(new RegExp(`"${k}"\\s+"([^"]*)"`, "i"))?.[1] ?? "";
    const avatar = path.join(root, "config", "avatarcache", `${steamId}.png`);
    const u: SteamUser = {
      steamId,
      accountName: f("AccountName"),
      persona: f("PersonaName"),
      avatarPath: existsSync(avatar) ? avatar : null,
    };
    users.push(u);
    if (f("MostRecent") === "1") mostRecent = u;
  }
  return mostRecent ?? users[0] ?? null;
}
