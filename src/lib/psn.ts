// ATLAS ARCADE — PlayStation Network reader.
//
// PSN has no public/keyless API, so this uses the same path Sony's own mobile
// app uses: an `npsso` cookie (grabbed once from a browser session) is exchanged
// for an OAuth code, then an access token, then the played-titles list.
//
// The npsso is a CREDENTIAL. It lives in a file outside src/ and is never
// returned to the client — routes expose game data only, never the token.
//
// Getting one: sign in at playstation.com, then open
//   https://ca.account.sony.com/api/v1/ssocookie
// and copy the npsso value from the JSON.

import { execFile } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const STORE = process.env.PSN_TOKEN_FILE || path.join(process.cwd(), ".psn.json");
const CLIENT_ID = process.env.PSN_CLIENT_ID ?? "";
const REDIRECT = "com.scee.psxandroid.scecompcall://redirect";
// Base64 "id:secret" for the token exchange. Never commit a real value.
const BASIC = process.env.PSN_CLIENT_BASIC ?? "";

interface Store {
  npsso?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface PsnGame {
  id: string;
  name: string;
  image: string | null;
  platform: string;
  lastPlayed: string | null;
  /** Total play time in minutes, when PSN reports it. */
  minutes: number | null;
  /** Netflix, YouTube etc. — the console files these under Media, not Games. */
  kind: "game" | "app";
  /** Store concept id — the only handle that builds a working store URL. */
  conceptId: string | null;
}

function read(): Store {
  if (!existsSync(STORE)) return {};
  try { return JSON.parse(readFileSync(STORE, "utf8")); } catch { return {}; }
}
function write(s: Store) {
  writeFileSync(STORE, JSON.stringify(s, null, 2), { encoding: "utf8", mode: 0o600 });
}

/** Save a new token, but only if Sony accepts it: a bad paste must not lose a working sign-in. */
export async function linkNpsso(npsso: string): Promise<void> {
  const before = read(), heldBefore = held.__psnHold;
  held.__psnHold = null;   // the player asked, so really ask Sony
  // Start clean: keeping the old refresh token would stay signed in as the old account.
  write({ npsso });
  try { await accessToken(); }
  catch (e) {
    if (before.npsso) { write(before); held.__psnHold = heldBefore; } else unlinkPsn();
    throw e;
  }
}
/** Forget the PSN sign-in on this PC: the npsso and every token made from it. */
export function unlinkPsn() {
  rmSync(STORE, { force: true });
}
export function isLinked(): boolean {
  return !!CLIENT_ID && !!read().npsso;
}

/**
 * Everything goes to curl through stdin, never the command line: arguments are
 * visible to other programs, and Node repeats them in its error messages. That
 * would put the PSN token in the page and the logs whenever Sony can't be reached.
 */
function curl(args: string[]): Promise<string> {
  const names: Record<string, string> = { "-H": "header", "-X": "request", "--data": "data" };
  const q = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, "")}"`;
  const cfg: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "-i") cfg.push("include");
    else if (names[args[i]]) { cfg.push(`${names[args[i]]} = ${q(args[i + 1])}`); i++; }
    else cfg.push(`url = ${q(args[i])}`);
  }
  return new Promise((resolve, reject) => {
    const child = execFile("curl", ["-s", "-m", "25", "-K", "-"], { maxBuffer: 16 * 1024 * 1024, timeout: 30_000, windowsHide: true },
      (err, out) => (err ? reject(new Error("PlayStation Network couldn't be reached")) : resolve(out)));
    child.stdin?.on("error", () => { /* reported by the callback above */ });
    child.stdin?.end(cfg.join("\n") + "\n");
  });
}

// A token Sony turned down stays turned down. Asking again on every page load and poll
// only earns a 429, so remember the answer. On globalThis: each route has its own module copy.
const REJECTED_MS = 60 * 60_000, BUSY_MS = 15 * 60_000;
const held = globalThis as unknown as { __psnHold?: { npsso: string; until: number; msg: string } | null };
function hold(npsso: string, ms: number, msg: string): Error {
  held.__psnHold = { npsso, until: Date.now() + ms, msg };
  return new Error(msg);
}

/** npsso cookie → one-shot OAuth code (returned in the 302 Location). */
async function authCode(npsso: string): Promise<string> {
  const url = `https://ca.account.sony.com/api/authz/v3/oauth/authorize`
    + `?access_type=offline&client_id=${CLIENT_ID}`
    + `&redirect_uri=${encodeURIComponent(REDIRECT)}`
    + `&response_type=code&scope=${encodeURIComponent("psn:mobile.v2.core psn:clientapp")}`;
  // -i to read the redirect header; deliberately NOT following it. (`-o /dev/null`
  // would be the tidier way to drop the body, but Windows curl has no /dev/null.)
  const out = await curl(["-i", "-H", `Cookie: npsso=${npsso}`, url]);
  const m = out.match(/[?&]code=(v3\.[^\s&"']+)/);
  if (!m) {
    if (/^HTTP\/\S+ 429/m.test(out)) throw hold(npsso, BUSY_MS, "PlayStation is limiting requests for this sign-in. Sign in again with a new token, or wait a while");
    if (/[?&]error=login_required/.test(out)) throw hold(npsso, REJECTED_MS, "PlayStation rejected the sign-in token. It has probably expired");
    throw new Error("PlayStation gave an unexpected answer");
  }
  return m[1];
}

async function tokenFrom(body: string): Promise<Store> {
  const out = await curl([
    "-X", "POST", "https://ca.account.sony.com/api/authz/v3/oauth/token",
    "-H", `Authorization: Basic ${BASIC}`,
    "-H", "Content-Type: application/x-www-form-urlencoded",
    "--data", body,
  ]);
  const j = JSON.parse(out);
  if (!j.access_token) throw new Error(j.error_description || j.error || "PSN returned no access token");
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    // 60s of slack so a token can't expire mid-request.
    expiresAt: Date.now() + Math.max(0, (j.expires_in ?? 3600) - 60) * 1000,
  };
}

async function accessToken(): Promise<string> {
  const s = read();
  if (!s.npsso) throw new Error("not linked — no npsso token on this machine");
  if (s.accessToken && s.expiresAt && Date.now() < s.expiresAt) return s.accessToken;
  const h = held.__psnHold;
  if (h && h.npsso === s.npsso && Date.now() < h.until) throw new Error(h.msg);

  if (s.refreshToken) {
    try {
      const fresh = await tokenFrom(
        `refresh_token=${encodeURIComponent(s.refreshToken)}&grant_type=refresh_token`
        + `&token_format=jwt&scope=${encodeURIComponent("psn:mobile.v2.core psn:clientapp")}`,
      );
      write({ ...s, ...fresh });
      return fresh.accessToken!;
    } catch { /* refresh died — fall through to a full npsso exchange */ }
  }

  const code = await authCode(s.npsso);
  const fresh = await tokenFrom(
    `code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(REDIRECT)}`
    + `&grant_type=authorization_code&token_format=jwt`,
  );
  write({ ...s, ...fresh });
  return fresh.accessToken!;
}

const PLATFORM: Record<string, string> = {
  ps5_native_game: "PS5", ps4_game: "PS4",
  ps5_native_media_app: "App", ps5_web_based_media_app: "App", ps4_media_app: "App",
  unknown: "PS",
};

/** Titles the player has actually played, newest first — what the PS5 home rail shows. */
export async function playedTitles(limit = 40): Promise<PsnGame[]> {
  const tok = await accessToken();
  const out = await curl([
    `https://m.np.playstation.com/api/gamelist/v2/users/me/titles?limit=${limit}&offset=0`,
    "-H", `Authorization: Bearer ${tok}`,
    "-H", "Accept-Language: en-US",
  ]);
  const j = JSON.parse(out);
  if (j.error) throw new Error(j.error.message ?? JSON.stringify(j.error));
  return (j.titles ?? []).map((t: Record<string, unknown>): PsnGame => ({
    id: String(t.titleId ?? t.name),
    name: String(t.name ?? "Unknown"),
    image: (t.imageUrl as string) ?? null,
    platform: PLATFORM[String(t.category)] ?? String(t.category ?? "PS"),
    lastPlayed: (t.lastPlayedDateTime as string) ?? null,
    minutes: typeof t.playDuration === "string" ? isoMinutes(t.playDuration) : null,
    kind: String(t.category).includes("media_app") ? "app" : "game",
    conceptId: (t.concept as { id?: number | string } | undefined)?.id != null
      ? String((t.concept as { id: number | string }).id) : null,
  }));
}

export interface PsnProfile {
  onlineId: string;
  /** The picture the player actually set, falling back to his default avatar. */
  avatar: string | null;
  plus: boolean;
  aboutMe: string | null;
}

/** PSN's account id, carried in the access token's JWT payload. */
function accountIdFrom(jwt: string): string {
  const seg = jwt.split(".")[1];
  if (!seg) throw new Error("access token is not a JWT — cannot read accountId");
  const json = Buffer.from(seg.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  const id = JSON.parse(json).account_id;
  if (!id) throw new Error("no account_id in access token");
  return String(id);
}

const biggest = (list: { size?: string; url?: string }[]) =>
  ["xl", "l", "m", "s"].map((sz) => list.find((a) => a.size === sz)).find(Boolean)?.url ?? null;

/** The signed-in PSN account — online ID, avatar, PS Plus state. */
export async function myProfile(): Promise<PsnProfile> {
  const tok = await accessToken();
  // `/users/me/profiles` 400s here; the endpoint wants the numeric account id.
  const out = await curl([
    `https://m.np.playstation.com/api/userProfile/v1/internal/users/${accountIdFrom(tok)}/profiles`,
    "-H", `Authorization: Bearer ${tok}`,
  ]);
  const j = JSON.parse(out);
  if (j.error) throw new Error(j.error.message ?? JSON.stringify(j.error));
  return {
    onlineId: String(j.onlineId ?? ""),
    avatar: biggest(j.personalDetail?.profilePictures ?? []) ?? biggest(j.avatars ?? []),
    plus: !!j.isPlus,
    aboutMe: j.aboutMe || null,
  };
}

export interface PsnFriend {
  accountId: string;
  onlineId: string;
  avatar: string | null;
  online: boolean;
  platform: string | null;
  lastOnline: string | null;
}

const chunk = <T,>(xs: T[], n: number) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * Friends with presence. PSN returns bare account ids, so names/avatars and
 * online state each need a second bulk call — batched rather than one request
 * per friend (the player has 417).
 */
export async function friendsWithPresence(detailFor = 60): Promise<{ total: number; online: PsnFriend[]; sample: PsnFriend[] }> {
  const tok = await accessToken();
  const id = accountIdFrom(tok);
  const auth = ["-H", `Authorization: Bearer ${tok}`];

  const ids: string[] = [];
  let total = 0;
  for (let offset = 0; offset < 1000; offset += 100) {
    const j = JSON.parse(await curl([
      `https://m.np.playstation.com/api/userProfile/v1/internal/users/${id}/friends?limit=100&offset=${offset}`, ...auth,
    ]));
    if (j.error) throw new Error(j.error.message ?? "friends fetch failed");
    total = j.totalItemCount ?? ids.length;
    ids.push(...(j.friends ?? []));
    if (ids.length >= total || !j.friends?.length) break;
  }

  // Presence for everyone — that's what "online friends" has to count.
  const presence = new Map<string, { online: boolean; platform: string | null; last: string | null }>();
  for (const part of chunk(ids, 50)) {
    const j = JSON.parse(await curl([
      `https://m.np.playstation.com/api/userProfile/v1/internal/users/basicPresences?accountIds=${part.join(",")}&type=primary`, ...auth,
    ]));
    for (const b of j.basicPresences ?? []) {
      presence.set(String(b.accountId), {
        online: b.availability === "availableToPlay",
        platform: b.primaryPlatformInfo?.platform ?? null,
        last: b.primaryPlatformInfo?.lastOnlineDate ?? null,
      });
    }
  }

  const onlineIds = ids.filter((x) => presence.get(x)?.online);
  // Names/avatars cost a call each batch, so only resolve who's shown.
  const need = [...new Set([...onlineIds, ...ids.slice(0, detailFor)])].slice(0, 120);
  const profiles = new Map<string, { onlineId: string; avatar: string | null }>();
  for (const part of chunk(need, 20)) {
    const j = JSON.parse(await curl([
      `https://m.np.playstation.com/api/userProfile/v1/internal/users/profiles?accountIds=${part.join(",")}`, ...auth,
    ]));
    // This endpoint drops accountId from each profile but returns them in the
    // order requested, so the id has to come from the request list by index.
    (j.profiles ?? []).forEach((pr: Record<string, unknown>, i: number) => {
      const a = part[i];
      if (!a) return;
      const pd = pr.personalDetail as { profilePictures?: { size?: string; url?: string }[] } | undefined;
      profiles.set(a, {
        onlineId: String(pr.onlineId ?? ""),
        avatar: biggest(pd?.profilePictures ?? []) ?? biggest((pr.avatars as { size?: string; url?: string }[]) ?? []),
      });
    });
  }

  const mk = (a: string): PsnFriend => ({
    accountId: a,
    onlineId: profiles.get(a)?.onlineId ?? "",
    avatar: profiles.get(a)?.avatar ?? null,
    online: !!presence.get(a)?.online,
    platform: presence.get(a)?.platform ?? null,
    lastOnline: presence.get(a)?.last ?? null,
  });

  return { total, online: onlineIds.map(mk), sample: ids.slice(0, detailFor).map(mk) };
}

export interface PsnEarned { platinum: number; gold: number; silver: number; bronze: number }
export interface PsnTrophySummary {
  level: number;
  progress: number;   // % toward the next level
  tier: number;
  earned: PsnEarned;
  total: number;
}
export interface PsnTrophyTitle {
  name: string;
  icon: string | null;
  platform: string;
  progress: number;   // % of that game's trophies earned
  earned: PsnEarned;
  /** How many the game has in total. */
  defined: PsnEarned;
}

const earnedOf = (e: Record<string, unknown> | undefined): PsnEarned => ({
  platinum: Number(e?.platinum ?? 0), gold: Number(e?.gold ?? 0),
  silver: Number(e?.silver ?? 0), bronze: Number(e?.bronze ?? 0),
});

/** The player's overall trophy level + bronze/silver/gold/platinum tally. */
export async function trophySummary(): Promise<PsnTrophySummary> {
  const tok = await accessToken();
  const j = JSON.parse(await curl([
    "https://m.np.playstation.com/api/trophy/v1/users/me/trophySummary",
    "-H", `Authorization: Bearer ${tok}`, "-H", "Accept-Language: en-US",
  ]));
  if (j.error) throw new Error(j.error.message ?? JSON.stringify(j.error));
  const earned = earnedOf(j.earnedTrophies);
  return {
    level: Number(j.trophyLevel ?? 0),
    progress: Number(j.progress ?? 0),
    tier: Number(j.tier ?? 0),
    earned,
    total: earned.platinum + earned.gold + earned.silver + earned.bronze,
  };
}

/** Per-game trophy progress, most-recently-earned first. */
export async function trophyTitles(limit = 10): Promise<PsnTrophyTitle[]> {
  const tok = await accessToken();
  const j = JSON.parse(await curl([
    `https://m.np.playstation.com/api/trophy/v1/users/me/trophyTitles?limit=${limit}`,
    "-H", `Authorization: Bearer ${tok}`, "-H", "Accept-Language: en-US",
  ]));
  if (j.error) throw new Error(j.error.message ?? JSON.stringify(j.error));
  return (j.trophyTitles ?? []).map((t: Record<string, unknown>): PsnTrophyTitle => ({
    name: String(t.trophyTitleName ?? "Unknown"),
    icon: (t.trophyTitleIconUrl as string) ?? null,
    platform: String(t.trophyTitlePlatform ?? "PS"),
    progress: Number(t.progress ?? 0),
    earned: earnedOf(t.earnedTrophies as Record<string, unknown> | undefined),
    defined: earnedOf(t.definedTrophies as Record<string, unknown> | undefined),
  }));
}

/** PSN reports play time as an ISO-8601 duration, e.g. PT41H13M17S. */
function isoMinutes(d: string): number | null {
  const m = d.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/);
  if (!m) return null;
  return (+(m[1] ?? 0) * 1440) + (+(m[2] ?? 0) * 60) + +(m[3] ?? 0);
}
