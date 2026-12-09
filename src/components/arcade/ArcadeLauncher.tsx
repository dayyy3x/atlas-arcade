"use client";

// ATLAS ARCADE — the LAUNCHER, rebuilt with Magic UI. Animated
// grid background, BlurFade tile entrances, and a BorderBeam on the focused
// game. Platform tabs + game rail, gamepad + keyboard focus engine. Phase 1
// seeds real installed TITLES as placeholder tiles; box art + real launch =
// Phase 2.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { BorderBeam } from "@/components/magicui/border-beam";
import { BlurFade } from "@/components/magicui/blur-fade";
import AllGames, { type AllGamesApi, type AnyGame } from "./AllGames";
import HomeTab, { type DiskGame, COMMUNITY_N, HOME_RECENT_N, HOME_RIGHT_N, homeFarRows, homeCentreRow, live, type Game, type HomeApi, type Friend, type Live } from "./HomeTab";
import BrandMark from "./BrandMark";
import RailButton, { RAIL_ICONS, RailStyles } from "./RailButton";
import { useSidebar } from "./useSidebar";
import ProfileView, { type FullProfile, type ProfileApi } from "./ProfileView";
import PlayStationTab, { type PsTile } from "./PlayStationTab";
import XboxNxeTab, { type XboxGame } from "./XboxNxeTab";
import SwitchTab, { type SwitchGame } from "./SwitchTab";
import Ps3XmbTab, { type Ps3Game } from "./Ps3XmbTab";
import StoreTab, { type StoreTabApi } from "./StoreTab";
import StoreDetail, { type StoreApi } from "./StoreDetail";
import TrophyView, { type TrophyApi } from "./TrophyView";
import type { StoreRow, StoreItem } from "@/lib/arcadeStore";
import type { Shelf } from "@/lib/arcadeShelf";
import PsBootIntro from "./PsBootIntro";
import SwitchBootIntro from "./SwitchBootIntro";
import { armSfxUnlock, audioPrefs, onSfxBlocked, setAudioPrefs, playSfx, setSfxMuted, type Bank, type Sfx } from "@/lib/arcadeSfx";
import { usePoll, REFRESH } from "@/lib/usePoll";
import ControlCenter, { Icon, Slash, type QuickSlot } from "./ControlCenter";
import PsLibrary, { type LibGame } from "./PsLibrary";
import HealthView, { type HealthApi } from "./HealthView";
import PowerSequence, { type PowerResult } from "./PowerSequence";

type Tab = { key: string; name: string; logo: string | null; color: string };
const EMPTY_SHELF: Shelf = { favorites: [], hidden: [], names: {}, history: [], wishlist: [], offProfile: [] };
/** A console's list the way the player wants it: hidden games gone, changed names applied. */
function dress<T extends { name: string }>(list: T[], key: (g: T) => string, shelf: Shelf): T[] {
  return list.filter((g) => !shelf.hidden.includes(key(g))).map((g) => { const name = shelf.names[key(g)]; return name ? { ...g, name } : g; });
}
/** A message that stays up until the player answers it. */
type Prompt = { kind: "fail" | "ask" | "note"; title: string; msg: string; yes?: { label: string; run: () => void }; at: number };
type Blockable = { /** Why it can't start right now, if it can't. */ blocked?: string | null };
type RomGame = Blockable & { id: string; name: string; art: string | null; system: "PS1" | "PS3" };
const TABS: Tab[] = [
  { key: "main", name: "Home", logo: null, color: "#3aa0ff" },
  { key: "playstation", name: "PlayStation", logo: "/arcade/logos/playstation.svg", color: "#5b8cff" },
  { key: "xbox", name: "Xbox", logo: "/arcade/logos/xbox.svg", color: "#66e04a" },
  { key: "switch", name: "Switch", logo: "/arcade/logos/nintendo.svg", color: "#ff3141" },
  { key: "store", name: "Store", logo: null, color: "#f5c542" },
  { key: "ps3", name: "PlayStation 3", logo: "/arcade/logos/ps3.svg", color: "#2f7be8" },
];
/** Bed level per tab — the console beds sit a touch over the arcade loop's 0.15. */
const BED_VOL: Record<string, number> = { playstation: 0.2, xbox: 0.18, switch: 0.18 };
/** How long a launch gets to take the screen before we assume it never will and
 * hand controller/nav back to Arcade. Kept short so a launch that doesn't blur the
 * browser (e.g. Steam already open) doesn't leave the pad dead for ages. A launch
 * that DOES take the screen blurs us and clears on refocus, independent of this. */
const HANDOFF_GRACE_MS = 6_000;
const LIB: Record<string, string[]> = {
  main: ["Elden Ring", "God of War Ragnarök", "Marvel's Spider-Man 2", "Ghost of Tsushima", "Resident Evil 4", "Batman: Arkham Knight", "Sifu", "Silent Hill 2", "Forza Horizon 5", "Little Nightmares III", "Demon Slayer", "Naruto Storm 4"],
  playstation: [],
  switch: [],   // live from /api/arcade/switch (Ryujinx game_dirs) — no placeholders

  store: ["Cyberpunk 2077", "Baldur's Gate 3", "Black Myth: Wukong", "Helldivers 2", "Dragon's Dogma 2", "Final Fantasy VII Rebirth", "Stellar Blade", "Palworld", "Hades II", "Star Wars Outlaws"],
  roms: [],   // live from /api/arcade/ps1 (DuckStation) — no placeholders
};
// Store price + ROM system badges (UI-only placeholders for now).
const STORE_PRICE: Record<string, string> = {
  "Cyberpunk 2077": "$29.99", "Baldur's Gate 3": "$59.99", "Black Myth: Wukong": "$59.99",
  "Helldivers 2": "$39.99", "Dragon's Dogma 2": "$69.99", "Final Fantasy VII Rebirth": "$69.99",
  "Stellar Blade": "$69.99", "Palworld": "$29.99", "Hades II": "$29.99", "Star Wars Outlaws": "$59.99",
};
const PS_CARDS = 6;
const EMPTY_MSG: Record<string, string> = {
  playstation: "Link your PlayStation account to stream your library (Phase 6)",
  switch: "Switch games load from Ryujinx (Phase 3)",
  store: "",
  roms: "Drop PS1 disc dumps in the PS1 games folder — they boot through DuckStation.",
  main: "",
};

function cover(title: string, color: string): string {
  let h = 0; for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) & 0xffff;
  const a = h % 360, b = (a + 40 + (h % 60)) % 360;
  return `linear-gradient(150deg, hsl(${a} 48% 24%), hsl(${b} 42% 12%)), ${color}`;
}

// Xbox NXE grid — box index → visual (col,row) so the d-pad can move focus box-to-box
// across the irregular layout (the center tile spans two rows). Order matches AREAS in
// XboxNxeTab: c1r1, center, c4r1, c1r2, c4r2, c1r3, c2r3, c3r3, c4r3. The player 2026-08-07.
const XB_POS: [number, number][] = [
  [1, 1], [2.5, 1.5], [4, 1],
  [1, 2], [4, 2],
  [1, 3], [2, 3], [3, 3], [4, 3],
];
function xbNeighbor(cur: number, dx: number, dy: number): number {
  const [cx, cy] = XB_POS[cur];
  let best = -1, bestScore = Infinity;
  for (let i = 0; i < XB_POS.length; i++) {
    if (i === cur) continue;
    const [x, y] = XB_POS[i];
    const ddx = x - cx, ddy = y - cy;
    if (dx > 0 && ddx <= 0.01) continue;
    if (dx < 0 && ddx >= -0.01) continue;
    if (dy > 0 && ddy <= 0.01) continue;
    if (dy < 0 && ddy >= -0.01) continue;
    const primary = dx !== 0 ? Math.abs(ddx) : Math.abs(ddy);
    const perp = dx !== 0 ? Math.abs(ddy) : Math.abs(ddx);
    const score = primary + perp * 3;   // heavy perpendicular penalty → stay in the lane
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

export default function ArcadeLauncher({ bedRef }: { bedRef: RefObject<HTMLAudioElement | null> }) {
  const [tab, setTab] = useState(0);
  const [row, setRow] = useState<0 | 1>(1);
  const [col, setCol] = useState(0);
  const [launching, setLaunching] = useState<string | null>(null);
  const [launchVia, setLaunchVia] = useState("Steam");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const promptRef = useRef<Prompt | null>(null);
  const showPrompt = useCallback((p: Omit<Prompt, "at"> | null) => {
    const next = p ? { ...p, at: Date.now() } : null;
    promptRef.current = next; setPrompt(next);
  }, []);
  /** Ⓐ on a prompt: its action, or just close it when there isn't one. */
  const answerPrompt = useCallback(() => {
    const p = promptRef.current;
    // The press that opened a prompt must not also answer it.
    if (!p || Date.now() - p.at < 400) return;
    showPrompt(null); p.yes?.run();
  }, [showPrompt]);
  const [health, setHealth] = useState(false);
  const healthRef = useRef(false);
  const healthApi = useRef<HealthApi | null>(null);
  const [trophies, setTrophies] = useState(false);
  const trophiesRef = useRef(false);
  const trophyApi = useRef<TrophyApi | null>(null);
  const openTrophies = useCallback((on: boolean) => { trophiesRef.current = on; setTrophies(on); }, []);
  const storeApi = useRef<StoreApi | null>(null);
  const storeTabApi = useRef<StoreTabApi | null>(null);
  const profileApi = useRef<ProfileApi | null>(null);
  const homeApi = useRef<HomeApi | null>(null);
  const railGamesRef = useRef<AnyGame[]>([]);
  const recentRef = useRef<AnyGame[]>([]);
  // Music and sounds are separate switches, remembered between visits.
  const [audio, setAudio] = useState(audioPrefs);
  const audioRef = useRef(audio);
  const toggleAudio = useCallback((k: "music" | "sfx") => {
    const next = { ...audioRef.current, [k]: !audioRef.current[k] };
    audioRef.current = next; setAudioPrefs(next); setAudio(next);
  }, []);
  const openHealth = useCallback((on: boolean) => { healthRef.current = on; setHealth(on); }, []);
  const [showProfile, setShowProfile] = useState(false);
  const [profile, setProfile] = useState<FullProfile | null>(null);
  const profileRef = useRef(false);

  // External (non-Steam) app handoff — PS Remote Play.
  const [psRemote, setPsRemote] = useState<boolean | null>(null);   // null = unknown
  const [psRemoteBusy, setPsRemoteBusy] = useState(false);
  const [powering, setPowering] = useState(false);
  const [powerResult, setPowerResult] = useState<PowerResult | null>(null);
  const [psLib, setPsLib] = useState(false);
  const [psLibFocus, setPsLibFocus] = useState(0);
  const psLibRef = useRef(false), psLibFocusRef = useRef(0);
  useEffect(() => { psLibRef.current = psLib; }, [psLib]);
  useEffect(() => { psLibFocusRef.current = psLibFocus; }, [psLibFocus]);
  // What the player chose about their games, saved by the server so every window agrees.
  const [shelf, setShelf] = useState<Shelf>(EMPTY_SHELF);
  const loadShelf = useCallback(() => {
    fetch("/api/arcade/shelf", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (d?.ok) setShelf(d); }).catch(() => { /* keep what's on screen */ });
  }, []);
  useEffect(() => { loadShelf(); window.addEventListener("focus", loadShelf); return () => window.removeEventListener("focus", loadShelf); }, [loadShelf]);
  const changeShelf = useCallback((change: Record<string, unknown>) => {
    fetch("/api/arcade/shelf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) })
      .then((r) => r.json())
      .then((d) => { if (!d?.ok) throw new Error(d?.error); setShelf(d); })
      .catch((e) => showPrompt({ kind: "fail", title: "That wasn't saved", msg: e?.message || "Arcade's server didn't answer." }));
  }, [showPrompt]);
  const wish = useCallback((item: StoreItem, on: boolean) => { playSfx(on ? "select" : "back", "arcade"); changeShelf({ op: "wish", item, on }); }, [changeShelf]);
  // Every game from every console, with search.
  const [allOpen, setAllOpen] = useState(false);
  const allRef = useRef(false);
  const allApi = useRef<AllGamesApi | null>(null);
  const [allQuery, setAllQuery] = useState("");
  const openAll = useCallback((on: boolean) => { allRef.current = on; setAllOpen(on); if (!on) setAllQuery(""); }, []);
  /** All games, already searched (a console or a game name, from the Library card). */
  const browseAll = useCallback((q: string) => { setAllQuery(q); openAll(true); playSfx("select", "arcade"); }, [openAll]);

  // Home-page controller focus: column (1 centre / 2 right / 3 far right),
  // row within that column, and sub-index for horizontal rows.
  const [hc, setHc] = useState(1);
  const [hr, setHr] = useState(0);
  const [hs, setHs] = useState(0);
  const hcRef = useRef(1), hrRef = useRef(0), hsRef = useRef(0);
  useEffect(() => { hcRef.current = hc; }, [hc]);
  useEffect(() => { hrRef.current = hr; }, [hr]);
  useEffect(() => { hsRef.current = hs; }, [hs]);

  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendsFresh, setFriendsFresh] = useState<Live | null>(null);
  const [profileFresh, setProfileFresh] = useState<Live | null>(null);
  const friendsRef = useRef<Friend[]>([]);
  const libRef = useRef<Game[]>([]);
  const tabRef = useRef(0), rowRef = useRef<0 | 1>(1), colRef = useRef(0), launchRef = useRef<string | null>(null);
  // Where the sidebar highlight sits, which is NOT where you are — scrolling the
  // rail only moves this, and Ⓐ (or right) is what actually enters that tab. A
  // console shouldn't boot just because you scrolled past it.
  const [rail, setRail] = useState(0);
  const { tucked, peek, setPeek, toggle: toggleSidebar } = useSidebar();
  const railRef = useRef(0);
  useEffect(() => { railRef.current = rail; }, [rail]);
  useEffect(() => { tabRef.current = tab; }, [tab]);
  useEffect(() => { rowRef.current = row; }, [row]);
  useEffect(() => { colRef.current = col; }, [col]);
  useEffect(() => { launchRef.current = launching; }, [launching]);

  // In every list below, "…All" is everything found and the plain name is dressed: hidden games gone, changed names applied.
  // Real installed library (Steam appmanifests via /api/arcade/library).
  const [libAll, setLib] = useState<Game[]>([]);
  const lib = useMemo(() => dress(libAll, (g) => `steam:${g.appid}`, shelf), [libAll, shelf]);
  // What the last scan couldn't read, by console. A failed scan never empties a list.
  const [problems, setProblems] = useState<Record<string, string | null>>({});
  const scanned = useCallback((who: string, problem?: string | null) => setProblems((p) => ({ ...p, [who]: problem ?? null })), []);
  const loadLib = useCallback(() => {
    return fetch("/api/arcade/library", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (d?.ok && Array.isArray(d.games)) setLib(d.games); scanned("Steam", d?.ok ? null : "Steam couldn't be read."); })
      .catch(() => scanned("Steam", "Steam couldn't be read."));
  }, [scanned]);
  useEffect(() => { loadLib(); }, [loadLib]);
  usePoll(loadLib, REFRESH.library);
  useEffect(() => { libRef.current = lib; }, [lib]);
  useEffect(() => { profileRef.current = showProfile; }, [showProfile]);
  useEffect(() => { friendsRef.current = friends; }, [friends]);
  // Friends + profile carry the freshness contract; keep it so the panels can
  // own up to serving last-known-good instead of quietly showing old presence.
  const loadFriends = useCallback(async () => {
    try {
      const d = await (await fetch("/api/arcade/friends", { cache: "no-store" })).json();
      if (Array.isArray(d?.friends) && d.friends.length) setFriends(d.friends);
      setFriendsFresh(live(d));
    } catch { /* leave the last good list on screen */ }
  }, []);
  const loadProfile = useCallback(async () => {
    try {
      const d = await (await fetch("/api/arcade/profile", { cache: "no-store" })).json();
      if (d?.ok) setProfile(d);
      setProfileFresh(live(d));
    } catch { /* ditto */ }
  }, []);
  useEffect(() => { loadFriends(); loadProfile(); }, [loadFriends, loadProfile]);
  usePoll(loadFriends, REFRESH.presence);
  usePoll(loadProfile, REFRESH.profile);
  const loadApps = useCallback(() => {
    fetch("/api/arcade/apps", { cache: "no-store" }).then((r) => r.json())
      .then((d) => {
        if (!d?.ok) return;
        const apps = (d.apps ?? []) as { id: string; installed: boolean }[];
        setPsRemote(!!apps.find((a) => a.id === "psremote")?.installed);
      }).catch(() => {});
  }, []);
  useEffect(loadApps, [loadApps]);
  usePoll(loadApps, REFRESH.apps);

  // Real PS5 library. Empty until an npsso token exists; the error is kept so
  // the tab can say "token expired" instead of silently showing an empty shelf.
  const [psnGames, setPsnGames] = useState<PsTile[]>([]);
  const [psnApps, setPsnApps] = useState<PsTile[]>([]);
  const [psnErr, setPsnErr] = useState<string | null>(null);
  const [psnLinked, setPsnLinked] = useState<boolean | null>(null);   // null = not read yet
  const [psnRaw, setPsnRaw] = useState<{ id: string; name: string; image: string | null; platform: string; minutes: number | null; lastPlayed: string | null; conceptId: string | null; kind: string }[]>([]);
  const [psMedia, setPsMedia] = useState(false);
  const psMediaRef = useRef(false);
  useEffect(() => { psMediaRef.current = psMedia; }, [psMedia]);
  const [psnFriends, setPsnFriends] = useState<{ total: number; online: number } | null>(null);
  const [pad, setPad] = useState<{ connected: boolean; battery: number | null; wired: boolean | null } | null>(null);
  const loadPsnFriends = useCallback(() => {
    fetch("/api/arcade/psn/friends", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (d?.ok) setPsnFriends({ total: d.total ?? 0, online: (d.online ?? []).length }); })
      .catch(() => {});
  }, []);
  const readPad = useCallback(() => {
    fetch("/api/arcade/controller", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (d?.ok) setPad({ connected: d.connected, battery: d.battery, wired: d.wired }); })
      .catch(() => {});
  }, []);
  useEffect(() => { loadPsnFriends(); readPad(); }, [loadPsnFriends, readPad]);
  usePoll(loadPsnFriends, REFRESH.presence);
  usePoll(readPad, REFRESH.presence);
  // PSN can't tell us what's downloaded, so the rail filters to the set the player
  // marks. Empty = no claim made, show everything.
  const [psInstalled, setPsInstalled] = useState<string[]>([]);
  const psInstalledRef = useRef<string[]>([]);
  useEffect(() => { psInstalledRef.current = psInstalled; }, [psInstalled]);
  useEffect(() => {
    fetch("/api/arcade/psn/installed", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (d?.ok) setPsInstalled(d.ids ?? []); }).catch(() => {});
  }, []);
  const toggleInstalled = useCallback((tileId: string) => {
    const id = tileId.replace(/^psn:/, "");
    const on = !psInstalledRef.current.includes(id);
    fetch("/api/arcade/psn/installed", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, installed: on }),
    }).then((r) => r.json()).then((d) => { if (d?.ok) setPsInstalled(d.ids ?? []); }).catch(() => {});
  }, []);
  const [psnMe, setPsnMe] = useState<{ onlineId: string; avatar: string | null; plus: boolean } | null>(null);
  // Second focus level on the PS tab: the news-card row under the tile rail.
  const [psDeep, setPsDeep] = useState(false);
  const [psCard, setPsCard] = useState(0);
  const psDeepRef = useRef(false), psCardRef = useRef(0);
  const psCardOpenRef = useRef<((i: number) => void) | null>(null);
  useEffect(() => { psDeepRef.current = psDeep; }, [psDeep]);
  useEffect(() => { psCardRef.current = psCard; }, [psCard]);
  const applyPsn = useCallback((d: { linked?: boolean; games?: unknown[]; error?: string; me?: { onlineId: string; avatar: string | null; plus: boolean } | null }) => {
    setPsnErr(d?.error ?? null);
    if (typeof d?.linked === "boolean") setPsnLinked(d.linked);
    if (d?.me?.onlineId) setPsnMe(d.me);
    const all = (d?.games ?? []) as { id: string; name: string; image: string | null; platform: string; minutes: number | null; lastPlayed: string | null; conceptId: string | null; kind: string }[];
    setPsnRaw(all);
    const toTile = (g: (typeof all)[number]): PsTile => ({
      id: `psn:${g.id}`, name: g.name, art: g.image, ready: true,
      action: "Open Remote Play",
      sub: `${g.platform}${g.minutes ? ` · ${Math.round(g.minutes / 60)} hrs played` : ""}. This opens Remote Play, then you start it on your PS5.`,
    });
    setPsnGames(all.filter((g) => g.kind !== "app").map(toTile));
    setPsnApps(all.filter((g) => g.kind === "app").map(toTile));
  }, []);
  // Only the newest read counts. Coming back from Sony's token page starts a read with
  // the old token; its late error must not undo the link that just succeeded.
  const psnSeq = useRef(0);
  const loadPsn = useCallback(() => {
    const n = ++psnSeq.current;
    return fetch("/api/arcade/psn", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (n === psnSeq.current) applyPsn(d); })
      .catch(() => { if (n === psnSeq.current) setPsnErr("Arcade's server didn't answer"); });
  }, [applyPsn]);
  useEffect(() => { loadPsn(); }, [loadPsn]);
  usePoll(loadPsn, REFRESH.psnGames);

  // Xbox: the account, its titles and achievement progress, read off the Xbox
  // app's own cache — no token to paste, nothing to link.
  const [xbGamesAll, setXbGames] = useState<XboxGame[]>([]);
  const xbGames = useMemo(() => dress(xbGamesAll, (g) => `xbox:${g.id}`, shelf), [xbGamesAll, shelf]);
  const [xbMe, setXbMe] = useState<{ gamertag: string; gamerscore: number; gamerpic: string | null; friends: number; gamePass: boolean } | null>(null);
  const [xbCacheErr, setXbCacheErr] = useState<string | null>(null);
  const [xbBusy, setXbBusy] = useState(false);
  const [xbDeep, setXbDeep] = useState(false);
  const [xbAch, setXbAch] = useState(0);
  const xbGamesRef = useRef<XboxGame[]>([]);
  const xbDeepRef = useRef(false), xbAchRef = useRef(0);
  useEffect(() => { xbGamesRef.current = xbGames; }, [xbGames]);
  useEffect(() => { xbDeepRef.current = xbDeep; }, [xbDeep]);
  useEffect(() => { xbAchRef.current = xbAch; }, [xbAch]);
  const loadXbox = useCallback(() => {
    return fetch("/api/arcade/xbox", { cache: "no-store" }).then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.games) && (d.games.length || !d.error)) setXbGames(d.games);
        scanned("Xbox", d?.error ? "Xbox games couldn't be read." : null);
        setXbMe(d?.me ?? null);
        setXbCacheErr(d?.error ?? null);
      })
      .catch((e) => { setXbCacheErr(String(e?.message ?? e)); scanned("Xbox", "Xbox games couldn't be read."); });
  }, [scanned]);
  useEffect(() => { loadXbox(); }, [loadXbox]);
  usePoll(loadXbox, REFRESH.library);

  // Switch library — the real Ryujinx dumps on disk, not the placeholder seed.
  const [swGamesAll, setSwGames] = useState<SwitchGame[]>([]);
  /** Bytes on disk for emulated games, by "<console>:<id>". */
  const [diskSizes, setDiskSizes] = useState<Record<string, number>>({});
  const swGames = useMemo(() => dress(swGamesAll, (g) => `switch:${g.id}`, shelf), [swGamesAll, shelf]);
  const swGamesRef = useRef<SwitchGame[]>([]);
  useEffect(() => { swGamesRef.current = swGames; }, [swGames]);
  const loadSwitch = useCallback(() => {
    return fetch("/api/arcade/switch", { cache: "no-store" }).then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.games)) setDiskSizes((s) => ({ ...s, ...Object.fromEntries(d.games.filter((g: { bytes?: number }) => g.bytes).map((g: SwitchGame & { bytes: number }) => [`${g.platform ?? "switch"}:${g.id}`, g.bytes])) }));
        if (Array.isArray(d?.games) && (d.games.length || !d.problem)) setSwGames(d.games.map((g: SwitchGame) => ({ id: g.id, name: g.name, art: g.art, platform: g.platform, blocked: g.blocked })));
        scanned("Switch", d?.problem);
      })
      .catch(() => scanned("Switch", "Switch and Wii U games couldn't be read."));
  }, [scanned]);
  useEffect(() => { loadSwitch(); }, [loadSwitch]);
  usePoll(loadSwitch, REFRESH.library);

  // Every emulator launch. The server answers only once the game is running, has
  // failed, or 45s pass, so what the overlay says is what actually happened.
  const bootEmu = useCallback((route: "switch" | "ps1" | "ps2" | "ps3", via: string, id: string, name: string, replace = false) => {
    if (launchRef.current !== null) return;
    launchRef.current = name; setLaunching(name); setLaunchVia(via); showPrompt(null);
    const retry = (again: boolean) => () => bootEmu(route, via, id, name, again);
    const fail = (msg: string) => showPrompt({ kind: "fail", title: `${name} didn't start`, msg, yes: { label: "Try again", run: retry(false) } });
    const clear = () => { if (launchRef.current === name) { launchRef.current = null; setLaunching(null); } };
    fetch(`/api/arcade/${route}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, replace }),
    }).then((r) => r.json())
      .then((d) => {
        clear(); loadShelf();
        if (d?.ok && d.state === "unconfirmed") {
          showPrompt({ kind: "note", title: `${name} may still be loading`, msg: `${d.emu} is open, but the game hasn't shown up yet.` });
        } else if (d?.code === "running") {
          showPrompt({ kind: "ask", title: `${d.emu} is already open`, msg: `Starting ${name} will close it. Save your game first, or you could lose progress.`, yes: { label: `Close it and play`, run: retry(true) } });
        } else if (!d?.ok) fail(d?.error || `${via} couldn't start it.`);
      })
      .catch(() => { clear(); fail("Arcade's server didn't answer."); });
  }, [showPrompt, loadShelf]);
  const bootSwitch = useCallback((i: number) => {
    const g = swGamesRef.current[i]; if (g) bootEmu("switch", g.platform === "wiiu" ? "Cemu" : "Ryujinx", g.id, g.name);
  }, [bootEmu]);

  // PS1 library — real disc dumps in the PS1 games folder, booted through DuckStation.
  // Lives on the ROMs tab. bios=false means DuckStation has no BIOS yet, so a
  // boot would black-screen — the boot POST returns that as a loud error.
  const [ps1GamesAll, setPs1Games] = useState<RomGame[]>([]);
  const ps1Games = useMemo(() => dress(ps1GamesAll, (g) => `ps1:${g.id}`, shelf), [ps1GamesAll, shelf]);
  const [ps1Bios, setPs1Bios] = useState(true);
  const ps1GamesRef = useRef<RomGame[]>([]);
  useEffect(() => { ps1GamesRef.current = ps1Games; }, [ps1Games]);
  // PS2 dumps (God of War II, …) — scanned from the PS2 games folder, booted via PCSX2.
  const [ps2GamesAll, setPs2Games] = useState<({ id: string; name: string; art: string | null } & Blockable)[]>([]);
  const ps2Games = useMemo(() => dress(ps2GamesAll, (g) => `ps2:${g.id}`, shelf), [ps2GamesAll, shelf]);
  // PS3 lives on its own XMB tab now — kept separate from the PS1 ROMs rail so
  // each boots through its own emulator (RPCS3 vs DuckStation).
  const [ps3GamesAll, setPs3Games] = useState<(Ps3Game & Blockable)[]>([]);
  const ps3Games = useMemo(() => dress(ps3GamesAll, (g) => `ps3:${g.id}`, shelf), [ps3GamesAll, shelf]);
  const ps3GamesRef = useRef<Ps3Game[]>([]);
  useEffect(() => { ps3GamesRef.current = ps3Games; }, [ps3Games]);
  // The player keeps his modern PlayStation exclusives (God of War Ragnarök, etc.) on
  // the PS3 tab too. These are PC/Steam installs, not PS3 dumps — they carry an
  // appid and launch through Steam instead of RPCS3. Appended AFTER the emulated
  // list so emulated indices still line up with bootPs3/ps3GamesRef.
  const PS3_STEAM_APPIDS = useMemo(() => new Set(["2322010"]), []);   // GoW Ragnarök
  const ps3SteamGames = useMemo(() => lib.filter((g) => PS3_STEAM_APPIDS.has(g.appid)), [lib, PS3_STEAM_APPIDS]);
  // Emulated PlayStation games also live on the PS3 tab. PS1 dumps (MK4, Need for
  // Speed III, …) launch through DuckStation, so they carry a ps1Id and route to
  // launchPs1 instead of RPCS3. Emulated PS3 stay FIRST so their indices line up
  // with bootPs3/ps3GamesRef; Steam + PS1 are appended and branch by their marker.
  const ps3TabGames = useMemo<Ps3Game[]>(() => [
    ...ps3Games,
    ...ps3SteamGames.map((g) => ({ id: `steam:${g.appid}`, name: g.name, art: g.header || g.portrait || null, appid: g.appid })),
    ...ps1Games.map((g) => ({ id: `ps1:${g.id}`, name: g.name, art: g.art, ps1Id: g.id, needsBios: !ps1Bios })),
    ...ps2Games.map((g) => ({ id: `ps2:${g.id}`, name: g.name, art: g.art, ps2Id: g.id })),
  ], [ps3Games, ps3SteamGames, ps1Games, ps2Games, ps1Bios]);
  // Emulated games with their size, for the Library card on Home.
  const diskGames = useMemo<DiskGame[]>(() => {
    const out: DiskGame[] = [];
    const add = (key: string, name: string, art: string | null, platform: string) => { const bytes = diskSizes[key]; if (bytes) out.push({ key, name, art, platform, bytes }); };
    for (const g of ps1GamesAll) add(`ps1:${g.id}`, g.name, g.art, "PS1");
    for (const g of ps2GamesAll) add(`ps2:${g.id}`, g.name, g.art, "PS2");
    for (const g of ps3GamesAll) add(`ps3:${g.id}`, g.name, g.art, "PS3");
    for (const g of swGamesAll) add(`${g.platform ?? "switch"}:${g.id}`, g.name, g.art, g.platform === "wiiu" ? "Wii U" : "Switch");
    return out;
  }, [diskSizes, ps1GamesAll, ps2GamesAll, ps3GamesAll, swGamesAll]);
  const loadPs1 = useCallback(() => {
    return Promise.all([
      fetch("/api/arcade/ps1", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      fetch("/api/arcade/ps3", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      fetch("/api/arcade/ps2", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]).then(([p1, p3, p2]) => {
      const list = (d: { games?: ({ id: string; name: string; art: string | null } & Blockable)[] } | null) =>
        Array.isArray(d?.games) ? d.games.map((g) => ({ id: g.id, name: g.name, art: g.art, blocked: g.blocked })) : [];
      // An unplugged drive reads as "no games": keep the last list and say what's missing.
      const usable = (d: { games?: unknown[]; problem?: string | null } | null) => !!d && (!!d.games?.length || !d.problem);
      if (usable(p1)) setPs1Games(list(p1).map((g) => ({ ...g, system: "PS1" as const })).sort((a, b) => a.name.localeCompare(b.name)));
      if (usable(p3)) setPs3Games(list(p3).sort((a, b) => a.name.localeCompare(b.name)));
      if (usable(p2)) setPs2Games(list(p2).sort((a, b) => a.name.localeCompare(b.name)));
      if (p1) setPs1Bios(p1.bios !== false);
      const sizes = (pre: string, d: { games?: { id: string; bytes?: number }[] } | null) => Object.fromEntries((d?.games ?? []).filter((g) => g.bytes).map((g) => [`${pre}:${g.id}`, g.bytes as number]));
      setDiskSizes((s) => ({ ...s, ...sizes("ps1", p1), ...sizes("ps2", p2), ...sizes("ps3", p3) }));
      for (const [who, d] of [["PS1", p1], ["PS2", p2], ["PS3", p3]] as const) scanned(who, d ? d.problem : `${who} games couldn't be read.`);
    });
  }, [scanned]);
  useEffect(() => { loadPs1(); }, [loadPs1]);
  const [scanning, setScanning] = useState(false);
  const rescan = useCallback(() => {
    setScanning(true);
    Promise.all([loadLib(), loadXbox(), loadSwitch(), loadPs1()]).finally(() => setScanning(false));
  }, [loadLib, loadXbox, loadSwitch, loadPs1]);
  usePoll(loadPs1, REFRESH.library);

  const launchPs1 = useCallback((id: string, name: string) => bootEmu("ps1", "DuckStation", id, name), [bootEmu]);
  const bootPs1 = useCallback((i: number) => {
    const g = ps1GamesRef.current[i]; if (!g) return;
    launchPs1(g.id, g.name);
  }, [launchPs1]);
  const launchPs2 = useCallback((id: string, name: string) => bootEmu("ps2", "PCSX2", id, name), [bootEmu]);
  const bootPs3 = useCallback((i: number) => {
    const g = ps3GamesRef.current[i]; if (g) bootEmu("ps3", "RPCS3", g.id, g.name);
  }, [bootEmu]);

  // Unified store feed (Steam + PlayStation + Xbox). Auto-updates server-side;
  const [store, setStore] = useState<StoreRow[]>([]);
  const [storeFresh, setStoreFresh] = useState<Live | null>(null);
  const [storeDetail, setStoreDetail] = useState<StoreItem | null>(null);
  const storeDetailRef = useRef<StoreItem | null>(null);
  useEffect(() => { storeDetailRef.current = storeDetail; }, [storeDetail]);
  const openStoreDetail = useCallback((it: StoreItem) => { playSfx("select", "arcade"); setStoreDetail(it); }, []);
  const loadStore = useCallback(() => {
    fetch("/api/arcade/store", { cache: "no-store" }).then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.rows)) {
          // The upstream feed can list the same title twice in one rail (e.g.
          // steam:460930) — dedupe per rail by id so React keys stay unique and
          // the card isn't drawn twice.
          setStore((d.rows as StoreRow[]).map((r) => {
            const seen = new Set<string>();
            return { ...r, items: r.items.filter((it) => seen.has(it.id) ? false : (seen.add(it.id), true)) };
          }));
        }
        setStoreFresh(live(d));
      })
      .catch(() => { /* keep last good on screen */ });
  }, []);
  useEffect(loadStore, [loadStore]);
  usePoll(loadStore, REFRESH.store);

  const [linkBusy, setLinkBusy] = useState(false);
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const linkPsn = useCallback((npsso: string) => {
    setLinkBusy(true); setLinkErr(null);
    fetch("/api/arcade/psn", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ npsso }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.ok) { setLinkErr(d?.error || "PlayStation didn't accept that token"); return; }
        colRef.current = 0; setCol(0); loadPsnFriends();
        return loadPsn();
      })
      .catch((e) => setLinkErr(String(e?.message ?? e)))
      .finally(() => setLinkBusy(false));
  }, [loadPsn, loadPsnFriends]);

  // Control Center — PS button drops it over whatever's on screen.
  const [cc, setCc] = useState(false);
  const [ccFocus, setCcFocus] = useState(0);
  const ccRef = useRef(false), ccFocusRef = useRef(0);
  useEffect(() => { ccRef.current = cc; }, [cc]);
  useEffect(() => { ccFocusRef.current = ccFocus; }, [ccFocus]);
  // A pad can't unlock audio — only a key or click can. Arm the unlock and let
  // the UI ask for that one press if the browser refuses a sound.
  const [audioBlocked, setAudioBlocked] = useState(false);
  useEffect(() => {
    armSfxUnlock();
    onSfxBlocked(() => setAudioBlocked(true));
    const clear = () => setAudioBlocked(false);
    window.addEventListener("pointerdown", clear);
    window.addEventListener("keydown", clear);
    return () => {
      onSfxBlocked(null);
      window.removeEventListener("pointerdown", clear);
      window.removeEventListener("keydown", clear);
    };
  }, []);

  const [clock, setClock] = useState("");
  useEffect(() => {
    const t = () => setClock(new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
    t(); const id = window.setInterval(t, 20_000); return () => window.clearInterval(id);
  }, []);

  // PS5 home rail. Store/Explore genuinely open Sony's public pages; Remote
  // Play genuinely launches. Library/Trophies/Plus are dimmed and say why —
  // they need a PSN token, so they don't pretend to have data.
  // One system tile. Remote Play, Store, Explore, Trophies, Plus, Friends and
  // Accessories were all noise next to the actual library.
  // Remote Play leads the rail: every game on this tab is on the console, so
  // streaming is the only way any of them actually starts.
  const psRemoteTile: PsTile = {
    id: "psremote", name: "PS Remote Play", glyph: "🎮",
    sub: psRemote === false
      ? "Sony's app isn't installed on this PC."
      : "Stream the PS5 to this machine. Opens in Sony's own window.",
    ready: psRemote !== false,
    action: psRemoteBusy ? "Starting…" : "▶ Start streaming",
  };

  const psApps: PsTile[] = [
    ...(psnGames.length ? [{
      id: "library", name: "Game Library", mark: "library" as const, ready: true, action: "▶ Open library",
      sub: psnErr ? `${psnGames.length} titles from the last time PlayStation answered.` : `All ${psnGames.length} titles on your account.`,
    }] : []),
    ...(psnLinked && !psnErr ? [{ id: "trophies", name: "Trophies", glyph: "🏆", ready: true, action: "▶ See trophies", sub: "Your level and progress in each game." }] : []),
    // Not linked and "linked, but Sony said no" are different problems, so they read differently.
    ...(psnLinked === false || psnErr ? [{
      id: "link", name: psnLinked === false ? "Link PlayStation" : "Sign in again", glyph: "🔑", ready: true, action: "Link",
      sub: psnLinked === false ? "Link your account to see your PS5 games, friends and trophies." : `${psnErr}.`,
    }] : []),
  ];

  const libGames: LibGame[] = psnRaw
    .filter((g) => g.kind !== "app")
    .map((g) => ({
      id: g.id, name: g.name, art: g.image, platform: g.platform,
      minutes: g.minutes, lastPlayed: g.lastPlayed, conceptId: g.conceptId,
      installed: !psInstalled.length || psInstalled.includes(g.id),
    }));
  const libRefG = useRef<LibGame[]>([]);
  libRefG.current = libGames;

  // Games tab = PS5/PS4 titles then the Library tile; Media tab = Netflix etc.
  const onConsole = (t: PsTile) => !psInstalled.length || psInstalled.includes(t.id.replace(/^psn:/, ""));
  const shownGames = dress(psnGames.filter(onConsole), (t) => t.id, shelf);
  const psTiles: PsTile[] = psMedia
    ? (psnApps.length ? psnApps.filter(onConsole) : psApps)
    : [psRemoteTile, ...shownGames, ...psApps];

  const onConsoleCount = shownGames.length;
  const padDetail = !pad
    ? "reading…"
    : !pad.connected ? "no controller paired"
    : pad.battery != null ? `${pad.battery}%${pad.wired ? " · wired" : ""}`
    : pad.wired ? "wired — charging" : "paired, level not reported";

  const ccChipsRef = useRef<QuickSlot[]>([]);
  const ccChips: QuickSlot[] = [
    { id: "home", label: "Home", icon: "home", detail: `${onConsoleCount} games on your PS5` },
    { id: "notifications", label: "Notifications", icon: "bell", inert: true,
      detail: "PSN doesn't expose notifications — nothing to show" },
    { id: "friends", label: "Friends", icon: "friends",
      badge: psnFriends?.online ? String(psnFriends.online) : null,
      live: !!psnFriends?.online,
      detail: psnFriends ? `${psnFriends.online} online of ${psnFriends.total}` : "reading PSN…" },
    { id: "controller", label: "Controller", icon: "pad",
      battery: pad?.battery ?? null, live: !!pad?.connected,
      inert: !pad?.connected, detail: padDetail },
    { id: "profile", label: psnMe?.onlineId ?? "Profile", icon: "profile",
      art: psnMe?.avatar ?? null, live: !!psnMe,
      detail: psnMe ? "open your profile" : "not linked" },
    { id: "music", label: audio.music ? "Music on" : "Music off", icon: "music", on: audio.music, detail: "background music" },
    { id: "sfx", label: audio.sfx ? "Sounds on" : "Sounds off", icon: "sound", on: audio.sfx, detail: "menu and startup sounds" },
    { id: "sidebar", label: tucked ? "Sidebar hidden" : "Sidebar showing", icon: "sidebar", on: !tucked, detail: "keep it open, or tuck it away until you need it" },
    { id: "health", label: "Health", icon: "health", detail: "see what works and fix what doesn't" },
    { id: "power", label: "Power", icon: "power", danger: true,
      detail: "quit Remote Play — the PS5 itself can't be powered off from here" },
  ];
  ccChipsRef.current = ccChips;

  const psTilesRef = useRef<PsTile[]>([]);
  psTilesRef.current = psTiles;

  // The Home tab is driven by the real library; other tabs keep their seeds.
  const games = TABS[tab].key === "main" ? lib.map((g) => g.name)
    : TABS[tab].key === "playstation" ? psTiles.map((t) => t.name)
    : TABS[tab].key === "switch" ? swGames.map((g) => g.name)
    : TABS[tab].key === "ps3" ? ps3TabGames.map((g) => g.name)
    : TABS[tab].key === "roms" ? ps1Games.map((g) => g.name)
    : (LIB[TABS[tab].key] ?? []);
  const active = TABS[tab];

  /** Which sound set a tab speaks in. Non-console tabs get the arcade's own. */
  const bankFor = useCallback((key: string): Bank => (
    key === "xbox" ? "xbox" : key === "switch" ? "switch" : key === "playstation" || key === "ps3" ? "ps" : "arcade"
  ), []);

  const ps = useCallback(() => TABS[tabRef.current].key === "playstation", []);

  // Console boot animation, played on the way INTO a console tab: the 360's own
  // clip for Xbox, a drawn one for PlayStation. It swallows input while it runs
  // — a pad press during it would otherwise launch whatever tile happens to be
  // focused — and any button skips it, like the console.
  const [intro, setIntro] = useState<null | "xbox" | "ps" | "switch" | "ps3">(null);
  // The Xbox boot clip stays reveal-gated: hidden (over a black backdrop) until
  // it's genuinely playing frame 0, so you never see its stale last frame flash
  // when the tab opens. Reset on end so it's parked at 0 for next time.
  const [introReady, setIntroReady] = useState(false);
  const introRef = useRef<null | "xbox" | "ps" | "switch" | "ps3">(null);
  const introVidRef = useRef<HTMLVideoElement | null>(null);
  const introPlayingRef = useRef(false);
  const endIntro = useCallback(() => {
    if (!introRef.current) return;
    introRef.current = null; setIntro(null);
    setIntroReady(false);
    const v = introVidRef.current;
    if (v) { v.pause(); try { v.currentTime = 0; } catch { /* not seekable yet */ } }
  }, []);

  // HANDOFF. Once a real game starts, the machine belongs to the game: Arcade stops
  // making noise and stops taking input, so a stick nudge meant for the game
  // isn't also walking this menu behind it. Two things put us away — a launch we
  // issued, and simply not being the focused window (alt-tab, or the game taking
  // the screen). Coming back to Arcade is what ends it.
  const [away, setAway] = useState(false);
  const awayRef = useRef(false);
  const handoffRef = useRef(false);
  const blurredRef = useRef(false);
  const handoffAtRef = useRef(0);
  /**
   * The one place away-ness is applied. Mutes the bed elements outright rather
   * than trusting the cross-fade to land — the arcade bed belongs to the parent,
   * so its ref can still be empty when the fade effect runs, and "you can hear
   * Arcade under your game" is the one failure this must not have.
   */
  const goAway = useCallback((next: boolean) => {
    awayRef.current = next; setAway(next); setSfxMuted(next);
    for (const el of [bedRef.current, psBedRef.current, xbBedRef.current, swBedRef.current]) {
      if (el) el.muted = next || !audioRef.current.music;
    }
  }, [bedRef]);

  useEffect(() => {
    const focusedNow = () => document.hasFocus() && !document.hidden;
    const settle = () => {
      const focused = focusedNow();
      if (!focused) blurredRef.current = true;
      // A game takes a few seconds to come up, so "we're still focused" right
      // after a launch means nothing — only focus regained AFTER it took the
      // screen ends the handoff.
      if (handoffRef.current && focused && blurredRef.current) handoffRef.current = false;
      // ...and if the screen was never taken, the launch didn't land. Don't
      // leave Arcade dead and silent because Steam refused.
      if (handoffRef.current && !blurredRef.current && Date.now() - handoffAtRef.current > HANDOFF_GRACE_MS) {
        handoffRef.current = false;
      }
      const next = handoffRef.current || !focused;
      if (next === awayRef.current) return;
      goAway(next);
    };
    // A blur EVENT is the trustworthy "something took the screen" signal —
    // hasFocus() can still read true for a moment while the game comes up.
    const onBlur = () => { blurredRef.current = true; settle(); };
    settle();
    window.addEventListener("focus", settle);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", settle);
    // Nothing fires an event for "a launch happened", so poll the pair. Cheap —
    // a couple of boolean compares a second.
    const iv = window.setInterval(settle, 500);
    return () => {
      window.removeEventListener("focus", settle);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", settle);
      window.clearInterval(iv);
      setSfxMuted(false);
    };
  }, [goAway]);
  /** Hand the machine to a game we just started. */
  const handOff = useCallback(() => {
    handoffRef.current = true; blurredRef.current = false; handoffAtRef.current = Date.now();
    goAway(true);
  }, [goAway]);

  // Each console tab gets its own bed — that console's own home-screen music —
  // so walking into a tab sounds like the console, not like the arcade. The
  // beds cross-fade; they never play over each other.
  const psBedRef = useRef<HTMLAudioElement | null>(null);
  const xbBedRef = useRef<HTMLAudioElement | null>(null);
  const swBedRef = useRef<HTMLAudioElement | null>(null);
  const fades = useRef(new Map<HTMLAudioElement, number>());
  const fadeTo = useCallback((el: HTMLAudioElement | null, target: number, ms: number) => {
    if (!el) return;
    const prev = fades.current.get(el);
    if (prev) window.clearInterval(prev);
    const step = 40, from = el.volume, n = Math.max(1, Math.round(ms / step));
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      el.volume = Math.max(0, Math.min(1, from + (target - from) * (i / n)));
      // Keep an audible bed alive — if anything paused it mid-fade (mobile
      // unlock races), re-assert play so it can't get stuck silent.
      if (target > 0 && el.paused) el.play().catch(() => {});
      if (i >= n) {
        window.clearInterval(id); fades.current.delete(el);
        if (target === 0) el.pause();
      }
    }, step);
    fades.current.set(el, id);
    if (target > 0 && el.paused) el.play().catch(() => {});
  }, []);

  useEffect(() => {
    const ps = new Audio("/arcade/music/ps-bed.mp3");
    const xb = new Audio("/arcade/music/xbox-bed.mp3");
    const sw = new Audio("/arcade/music/switch-bed.mp3");
    // preload "none": only one console tab's bed is ever needed, so eager-loading
    // all three pins the network from page load. Each is an 8-minute seamless
    // loop normalised to −19 LUFS, entered at a random point so a session doesn't
    // always open on the same bar.
    const enter = (el: HTMLAudioElement) => () => {
      if (!Number.isFinite(el.duration) || el.duration < 30) return;
      try { el.currentTime = Math.random() * (el.duration - 20); } catch { /* not seekable */ }
    };
    const entries = new Map<HTMLAudioElement, () => void>();
    for (const el of [ps, xb, sw]) {
      el.loop = true; el.preload = "none"; el.volume = 0;
      const fn = enter(el);
      entries.set(el, fn);
      el.addEventListener("loadedmetadata", fn, { once: true });
    }
    psBedRef.current = ps; xbBedRef.current = xb; swBedRef.current = sw;
    const fadeMap = fades.current;
    return () => {
      ps.pause(); xb.pause(); sw.pause();
      entries.forEach((fn, el) => el.removeEventListener("loadedmetadata", fn));
      psBedRef.current = null; xbBedRef.current = null; swBedRef.current = null;
      fadeMap.forEach((id) => window.clearInterval(id));
      fadeMap.clear();
    };
  }, []);

  const bedFor = useCallback((key: string) => (
    key === "playstation" || key === "ps3" ? psBedRef.current
      : key === "xbox" ? xbBedRef.current
        : key === "switch" ? swBedRef.current
          : bedRef.current
  ), [bedRef]);

  // Single source of truth for the console beds: exactly ONE is audible (the
  // active tab's), every other is faded to 0 and paused. Reads refs so it can be
  // called imperatively (from the mobile-unlock gesture) as well as reactively.
  const syncBeds = useCallback(() => {
    const active = bedFor(TABS[tabRef.current].key);
    for (const [el, vol] of [[bedRef.current, 0.15], [psBedRef.current, BED_VOL.playstation],
      [xbBedRef.current, BED_VOL.xbox], [swBedRef.current, BED_VOL.switch]] as const) {
      // A boot clip owns the room while it runs — the music waits until it ends
      // or gets skipped, then comes up under the dash. Same for a game: while
      // it has the machine, every bed is down. Outgoing bed cuts fast (400ms) so
      // switching tabs doesn't leave two consoles' music overlapping.
      if (el) el.muted = awayRef.current || !audioRef.current.music;
      if (el === active && !introRef.current && !awayRef.current && audioRef.current.music) fadeTo(el, vol, 1200);
      else fadeTo(el, 0, el === active ? 250 : 400);
    }
  }, [fadeTo, bedFor, bedRef]);

  const tabKey = TABS[tab].key;
  useEffect(() => { syncBeds(); }, [tabKey, intro, away, audio.music, syncBeds]);

  // Mobile: the beds are HTMLAudioElements and a browser only lets .play() run
  // from a real user gesture — but the tab-change fade above is NOT one, so on a
  // phone the music never gets permission and stays silent. On the first
  // touch/click, unlock every bed with a gesture-initiated play at volume 0,
  // then hand straight back to syncBeds so exactly one is audible. (The old
  // version captured+restored each bed's live volume, which could leave a
  // mid-fade bed playing = two tabs' music overlapping. iOS still honours the
  // hardware mute switch for HTML audio — that's the user's to flip, not ours.)
  useEffect(() => {
    const prime = () => {
      const beds = [bedRef.current, psBedRef.current, xbBedRef.current, swBedRef.current].filter(Boolean) as HTMLAudioElement[];
      if (!beds.length) return; // elements not mounted yet — wait for the next gesture
      for (const el of beds) { el.volume = 0; el.play().catch(() => {}); }
      syncBeds();
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("touchstart", prime);
    };
    window.addEventListener("pointerdown", prime, { passive: true });
    window.addEventListener("touchstart", prime, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("touchstart", prime);
    };
  }, [syncBeds]);

  // Duck whichever bed is actually playing — on a console tab the arcade bed is silent.
  const duck = useCallback(() => {
    const k = TABS[tabRef.current].key;
    const bed = bedFor(k);
    // Ducking restores to base volume — during a boot clip that would hand the
    // music back mid-intro, so leave the beds alone.
    if (!bed || introRef.current || !audioRef.current.music) return;
    const base = BED_VOL[k] ?? 0.15;
    bed.volume = base * 0.33;
    window.setTimeout(() => { if (bed.volume < base) bed.volume = base; }, 900);
  }, [bedFor]);
  const rumble = useCallback((s: number, w: number, ms: number) => {
    const pads = navigator.getGamepads?.() ?? [];
    for (const gp of pads) {
      // @ts-ignore vibrationActuator not in all TS dom libs
      const act = gp?.vibrationActuator; if (act?.playEffect) act.playEffect("dual-rumble", { duration: ms, strongMagnitude: s, weakMagnitude: w }).catch(() => {}); }
  }, []);

  // Hand off to PS Remote Play. It's a native app that owns its own window —
  // it cannot render inside this page — so we launch it and report honestly
  // whether Windows actually started it.
  const launchRemotePlay = useCallback(() => {
    if (psRemoteBusy) return;
    if (psRemote === false) { playSfx("blocked"); showPrompt({ kind: "note", title: "Remote Play isn't installed", msg: "Install PS Remote Play from PlayStation's website, then try again." }); return; }
    setPsRemoteBusy(true); playSfx("launch"); duck(); rumble(0.4, 0.6, 160);
    handOff();
    const fail = (msg: string) => {
      handoffRef.current = false;
      showPrompt({ kind: "fail", title: "Remote Play didn't open", msg, yes: { label: "Try again", run: () => launchRemotePlay() } });
    };
    fetch("/api/arcade/apps", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app: "psremote" }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.ok) fail(d?.error || "It didn't start.");
        else if (d.state === "starting") { handoffRef.current = false; showPrompt({ kind: "note", title: "Remote Play is still starting", msg: "Its window should appear soon." }); }
      })
      .catch(() => fail("Arcade's server didn't answer."))
      .finally(() => setPsRemoteBusy(false));
  }, [psRemote, psRemoteBusy, duck, rumble, handOff, showPrompt]);

  // Xbox launch: installed titles start through the shell, everything else opens
  // its Store page — the route decides, and reports which one actually happened.
  const launchXboxGame = useCallback((g: XboxGame) => {
    if (xbBusy) return;
    setXbBusy(true);
    playSfx(g.installed ? "launch" : "select", "xbox"); duck(); rumble(0.4, 0.6, 160);
    // Only an installed title actually takes the machine — the Store page opens
    // in its own window and Arcade keeps running behind it.
    if (g.installed) handOff();
    const fail = (msg: string) => {
      handoffRef.current = false;
      showPrompt({ kind: "fail", title: g.installed ? `${g.name} didn't start` : "The Store didn't open", msg, yes: { label: "Try again", run: () => launchXboxGame(g) } });
    };
    fetch("/api/arcade/xbox", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: g.id }),
    })
      .then((r) => r.json())
      .then((d) => { if (!d?.ok) fail(d?.error || "Windows refused it."); })
      .catch(() => fail("Arcade's server didn't answer."))
      .finally(() => setXbBusy(false));
  }, [xbBusy, duck, rumble, handOff, showPrompt]);
  const launchXbox = useCallback((i: number) => { const g = xbGamesRef.current[i]; if (g) launchXboxGame(g); }, [launchXboxGame]);

  const selectPsTile = useCallback((i: number) => {
    const t = psTilesRef.current[i];
    if (!t?.ready) { playSfx("blocked"); return; }
    if (t.id === "psremote" || t.id.startsWith("psn:")) { launchRemotePlay(); return; }
    if (t.id === "trophies") { playSfx("select"); openTrophies(true); return; }
    if (t.id === "link") { document.querySelector<HTMLInputElement>("#arcade-root input[type=password]")?.focus(); return; }
    if (t.id === "library") {
      playSfx("select");
      psLibRef.current = true; setPsLib(true);
      psLibFocusRef.current = 0; setPsLibFocus(0);
      return;
    }
    playSfx("select");
    if (t.url) window.open(t.url, "_blank", "noopener");
  }, [launchRemotePlay, openTrophies]);

  const toggleCc = useCallback((on?: boolean) => {
    const next = on ?? !ccRef.current;
    if (next === ccRef.current) return;
    ccRef.current = next; setCc(next); setCcFocus(0); ccFocusRef.current = 0;
    playSfx(next ? "control" : "controlclose");
    rumble(0.2, 0.35, 90);
  }, [rumble]);

  useEffect(() => {
    if (!intro) return;
    window.addEventListener("keydown", endIntro);
    window.addEventListener("pointerdown", endIntro);
    if (intro !== "xbox") {
      // Was playSfx("control") — the Control Center swell standing in for a boot
      // chime, so powering on sounded like opening a menu. Now its own synthesised
      // power-on swell. Switch is the exception: its intro fires its own click
      // track, so the rails land on the clicks.
      if (intro === "ps") playSfx("boot");
      return () => {
        window.removeEventListener("keydown", endIntro);
        window.removeEventListener("pointerdown", endIntro);
      };
    }
    introPlayingRef.current = false;
    setIntroReady(false);   // keep the video hidden until it's playing frame 0
    const v = introVidRef.current;
    if (v) {
      v.currentTime = 0;
      v.volume = 0.85;
      // muted is sticky — one blocked attempt and every later boot is silent
      // unless it's cleared here.
      v.muted = !audioRef.current.sfx;
      // Sound needs the click that opened the tab to count as the gesture; if
      // the browser refuses, run it muted rather than sit on a black screen.
      v.play().catch(() => { v.muted = true; v.play().catch(endIntro); });
    }
    // Two backstops. If playback never actually starts — a browser without an
    // H.264 decoder shows a black rectangle and fires nothing — bail rather
    // than sitting on it. And if it starts but never ends, cut it loose after
    // the clip's length.
    const started = window.setTimeout(() => { if (!introPlayingRef.current) endIntro(); }, 6000);
    const bail = window.setTimeout(endIntro, 11_000);
    return () => {
      window.removeEventListener("keydown", endIntro);
      window.removeEventListener("pointerdown", endIntro);
      window.clearTimeout(started);
      window.clearTimeout(bail);
    };
  }, [intro, endIntro]);

  const setTabClamped = useCallback((i: number, silent = false) => {
    psDeepRef.current = false; setPsDeep(false);
    xbDeepRef.current = false; setXbDeep(false);
    xbAchRef.current = 0; setXbAch(0);
    const to = TABS[(i + TABS.length) % TABS.length].key;
    const boot = to === "xbox" ? "xbox" : to === "playstation" ? "ps" : to === "switch" ? "switch" : null;
    const booting = !!boot && TABS[tabRef.current].key !== to;
    if (booting) { introRef.current = boot; setIntro(boot); }
    else if (!boot) endIntro();
    const n = (i + TABS.length) % TABS.length;
    tabRef.current = n; setTab(n); railRef.current = n; setRail(n);
    colRef.current = 0; setCol(0); duck(); rumble(0.12, 0.25, 50);
    // Pop from the bank of the tab you land on, so the console you're entering is
    // the one you hear — but NOT when that tab boots, or the pop steps on the
    // console's own power-on sound, and NOT when the caller already spoke.
    if (!booting && !silent) playSfx("pop", bankFor(TABS[n].key));
  }, [duck, rumble, endIntro, bankFor]);

  // L1/R1 turn the page WITHIN a console tab, the way the console's own bumpers
  // do — Games ↔ Media on PS5, Games ↔ Achievements on the 360. Off a console
  // tab there's no page to turn, so they fall back to walking the rail.
  const shoulder = useCallback((dir: 1 | -1) => {
    if (introRef.current) { endIntro(); return; }
    if (promptRef.current || healthRef.current || allRef.current || trophiesRef.current || storeDetailRef.current || ccRef.current) return;
    const k = TABS[tabRef.current].key;
    if (k === "playstation") {
      const to = dir > 0;
      if (to === psMediaRef.current) return;
      // Media is disabled in the header when nothing's linked — the bumper has
      // to respect that or it pages into an empty screen.
      if (to && !psnApps.length) { playSfx("blocked"); return; }
      psMediaRef.current = to; setPsMedia(to);
      psDeepRef.current = false; setPsDeep(false);
      colRef.current = 0; setCol(0);
      playSfx("tab"); rumble(0.1, 0.2, 40);
      return;
    }
    if (k === "xbox") {
      const to = dir > 0;
      if (to === xbDeepRef.current) return;
      xbDeepRef.current = to; setXbDeep(to);
      xbAchRef.current = 0; setXbAch(0);
      playSfx(to ? "achievement" : "up", "xbox"); rumble(0.1, 0.2, 40);
      return;
    }
    if (k === "store" && rowRef.current === 1) { storeTabApi.current?.section(dir); playSfx("tab", "arcade"); return; }
    setTabClamped(tabRef.current + dir);
  }, [setTabClamped, rumble, endIntro, psnApps.length]);

  /** Commit the sidebar highlight: switch to that tab and drop focus into it. */
  const enterRail = useCallback(() => {
    // Consoles announce themselves with their own boot sound, so only the
    // arcade's own tabs get a confirm click here.
    const bk = bankFor(TABS[railRef.current].key);
    const confirmed = bk === "arcade";
    if (confirmed) playSfx("select", bk);
    if (railRef.current !== tabRef.current) setTabClamped(railRef.current, confirmed);
    rowRef.current = 1; setRow(1); rumble(0.1, 0.2, 40);
  }, [setTabClamped, rumble, bankFor]);

  const move = useCallback((dx: number, dy: number) => {
    if (introRef.current) { endIntro(); return; }
    if (promptRef.current) return;
    if (ccRef.current) {
      const n = Math.max(0, Math.min(ccChipsRef.current.length - 1, ccFocusRef.current + dx));
      if (dx && n !== ccFocusRef.current) { ccFocusRef.current = n; setCcFocus(n); playSfx("nav"); }
      return;
    }
    if (healthRef.current) {
      if (dx) healthApi.current?.move(dx > 0 ? 1 : -1); else if (dy) healthApi.current?.scroll(dy > 0 ? 1 : -1);
      return;
    }
    if (allRef.current) { allApi.current?.move(dx, dy); playSfx("nav", "arcade"); return; }
    if (trophiesRef.current) { if (dy) trophyApi.current?.move(dy); return; }
    if (storeDetailRef.current) { if (dx) storeApi.current?.move(dx > 0 ? 1 : -1); return; }
    if (launchRef.current !== null) return;
    if (profileRef.current) { if (dy) profileApi.current?.scroll(dy); return; }
    // SIDEBAR focused: up/down walks the highlight, right commits it and steps
    // into the content. Nothing opens until you commit.
    if (rowRef.current === 0) {
      if (dy !== 0) {
        const n = (railRef.current + (dy > 0 ? 1 : -1) + TABS.length) % TABS.length;
        railRef.current = n; setRail(n);
        playSfx("nav", bankFor(TABS[n].key));
        rumble(0.1, 0.2, 40);
        return;
      }
      if (dx > 0) { enterRail(); }
      return;
    }
    // ── HOME PAGE: full 2D focus grid across all three columns ──
    if (TABS[tabRef.current].key === "main") {
      const lens: Record<number, number[]> = {
        1: homeCentreRow(railGamesRef.current.length),                    // hero / trending / downloads
        2: new Array(HOME_RIGHT_N).fill(1),            // games → joins → recents
        3: new Array(homeFarRows(friendsRef.current.length)).fill(1),  // profile + friends
      };
      let c = hcRef.current, r = hrRef.current, s = hsRef.current;
      const rowsIn = (cc: number) => lens[cc].length;
      const itemsIn = (cc: number, rr: number) => lens[cc][Math.min(rr, rowsIn(cc) - 1)] ?? 1;
      // Home has the same grammar as a console dash: a tick along a row, up/down
      // between rows, a page turn crossing columns, and the back sound on the way
      // out to the sidebar — one flat tick for all four reads as a stuck key.
      const tick = (e: Sfx = "nav") => { playSfx(e, "arcade"); rumble(0.1, 0.2, 40); };

      if (dy !== 0) {
        const nr = Math.max(0, Math.min(rowsIn(c) - 1, r + (dy > 0 ? 1 : -1)));
        // Home grid uses ONE consistent nav tick for all four directions (the player
        // 2026-08-07: up made a sound but down/left/right didn't "make the same
        // noise"). The old up/down-specific sounds were the odd ones out — and
        // "down" is globally silenced in playSfx (the grating whistle), so moving
        // down was dead silent. `tick()` defaults to "nav" = same as horizontal.
        if (nr !== r) { r = nr; s = 0; tick(); }
      } else if (dx !== 0) {
        const n = itemsIn(c, r);
        if (dx > 0 && s < n - 1) { s += 1; tick(); }
        else if (dx < 0 && s > 0) { s -= 1; tick(); }
        else if (dx > 0 && c < 3) { c += 1; r = Math.min(r, rowsIn(c) - 1); s = 0; tick("tab"); }
        else if (dx < 0 && c > 1) { c -= 1; r = Math.min(r, rowsIn(c) - 1); s = 0; tick("tab"); }
        else if (dx < 0 && c === 1) { rowRef.current = 0; setRow(0); tick("back"); return; }
      }
      hcRef.current = c; hrRef.current = r; hsRef.current = s;
      setHc(c); setHr(r); setHs(s);
      // keep the trending rail's own index in sync so the hero follows it
      if (c === 1 && r === 1) { colRef.current = s; setCol(s); }
      return;
    }

    // LIBRARY GRID: 6 across, wraps by row.
    if (psLibRef.current) {
      const n = libRefG.current.length;
      if (!n) return;
      const step = dx !== 0 ? dx : dy * 6;
      const next = Math.max(0, Math.min(n - 1, psLibFocusRef.current + step));
      if (next !== psLibFocusRef.current) {
        psLibFocusRef.current = next; setPsLibFocus(next); playSfx("nav"); rumble(0.1, 0.2, 40);
      }
      return;
    }

    // PLAYSTATION: up/down toggles between the tile rail and the card row, and
    // the tab slides the whole screen when you drop down — same as the console.
    if (TABS[tabRef.current].key === "playstation") {
      if (dy > 0 && !psDeepRef.current) { psDeepRef.current = true; setPsDeep(true); playSfx("down"); rumble(0.1, 0.2, 40); return; }
      if (dy < 0 && psDeepRef.current) { psDeepRef.current = false; setPsDeep(false); playSfx("up"); rumble(0.1, 0.2, 40); return; }
      if (dy !== 0) return;
      if (psDeepRef.current) {
        const n = Math.max(0, Math.min(PS_CARDS - 1, psCardRef.current + dx));
        if (n !== psCardRef.current) { psCardRef.current = n; setPsCard(n); playSfx("card"); rumble(0.1, 0.2, 40); }
        else if (dx < 0) { rowRef.current = 0; setRow(0); playSfx("back"); rumble(0.1, 0.2, 40); }
        return;
      }
    }

    // XBOX: same two-level shape as the console dash — the tile rail, and the
    // achievement strip one row down.
    if (TABS[tabRef.current].key === "xbox") {
      // The d-pad moves the selection in ANY direction now (up/down
      // were dead, so it felt like you couldn't move through the boxes). The center
      // tile is always the focused game and the surrounding boxes rotate through it,
      // so each press just advances the selection. Games ↔ achievements view switch is
      // still the BUMPERS ONLY — up/down moves the highlight, it does NOT flip the page
      // (that accidental-flip was the reason dy was disabled in the first place).
      const step = dx !== 0 ? dx : dy;
      if (xbDeepRef.current) {
        const n = Math.max(0, Math.min(8, xbAchRef.current + step));
        if (n !== xbAchRef.current) { xbAchRef.current = n; setXbAch(n); playSfx("nav", "xbox"); rumble(0.1, 0.2, 40); }
        else if (dx < 0) { rowRef.current = 0; setRow(0); playSfx("back", "xbox"); rumble(0.1, 0.2, 40); }
        return;
      }
      // GAMES GRID: focus moves box-to-box like the mouse (the player 2026-08-07). `col` is
      // the global focused index, so box = col % 9 and page = floor(col / 9). Off an
      // edge, page-turn L/R; off the left edge on page 0, drop back to the sidebar.
      const g = xbGamesRef.current;
      if (!g.length) { if (dx < 0) { rowRef.current = 0; setRow(0); } return; }
      const XPER = 9;
      const b = ((colRef.current % XPER) + XPER) % XPER;
      const page = Math.floor(colRef.current / XPER);
      const nb = xbNeighbor(b, dx, dy);
      if (nb >= 0) {
        const nc = page * XPER + nb;
        if (nc < g.length && nc !== colRef.current) { colRef.current = nc; setCol(nc); xbAchRef.current = 0; setXbAch(0); playSfx("nav", "xbox"); rumble(0.1, 0.2, 40); }
        return;
      }
      if (dx > 0) {
        const nc = (page + 1) * XPER + (({ 2: 0, 4: 3, 8: 5 } as Record<number, number>)[b] ?? 0);
        if (nc < g.length) { colRef.current = nc; setCol(nc); xbAchRef.current = 0; setXbAch(0); playSfx("tab", "xbox"); rumble(0.1, 0.2, 40); }
        return;
      }
      if (dx < 0) {
        if (page > 0) { const nc = (page - 1) * XPER + (({ 0: 2, 3: 4, 5: 8 } as Record<number, number>)[b] ?? 2); colRef.current = nc; setCol(nc); xbAchRef.current = 0; setXbAch(0); playSfx("tab", "xbox"); rumble(0.1, 0.2, 40); }
        else { rowRef.current = 0; setRow(0); playSfx("back", "xbox"); rumble(0.1, 0.2, 40); }
        return;
      }
      return;
    }

    // STORE: it knows its own layout; we only hear when to step out to the sidebar.
    if (TABS[tabRef.current].key === "store") {
      const stayed = storeTabApi.current?.move(dx, dy) ?? dx >= 0;
      if (!stayed) { rowRef.current = 0; setRow(0); }
      playSfx(stayed ? "nav" : "back", "arcade"); rumble(0.1, 0.2, 40);
      return;
    }

    // SWITCH: a single horizontal rail, drawn from the live Switch library
    // (swGames), NOT the seeded LIB rails — so it needs its own walk or the
    // generic block below reads an empty LIB["switch"] and nothing moves.
    if (TABS[tabRef.current].key === "switch") {
      if (dy !== 0) return;
      const g = swGamesRef.current;
      if (!g.length) { if (dx < 0) { rowRef.current = 0; setRow(0); } return; }
      const n = Math.max(0, Math.min(g.length - 1, colRef.current + dx));
      if (n !== colRef.current) { colRef.current = n; setCol(n); playSfx("nav", "switch"); rumble(0.1, 0.2, 40); }
      else if (dx < 0) { rowRef.current = 0; setRow(0); playSfx("back", "switch"); rumble(0.1, 0.2, 40); }
      return;
    }

    // PS3 (XMB): a vertical member column. Up/down walks it (the XMB's natural
    // axis); left/right step it too so the pad feels alive either way. Left at
    // the top edge backs out to the sidebar, matching the other console tabs.
    // PS3 (XMB): the ported Ps3XmbTab owns its own keyboard/touch navigation
    // (←/→ category, ↑/↓ sub-item), so the launcher does nothing here.
    if (TABS[tabRef.current].key === "ps3") return;

    // ROMs (PS1): a single horizontal rail from the live DuckStation library —
    // same shape as Switch, its own source so the generic LIB block below (now
    // empty for roms) doesn't strand the cursor past the last real tile.
    if (TABS[tabRef.current].key === "roms") {
      if (dy !== 0) return;
      const g = ps1GamesRef.current;
      if (!g.length) { if (dx < 0) { rowRef.current = 0; setRow(0); } return; }
      const n = Math.max(0, Math.min(g.length - 1, colRef.current + dx));
      if (n !== colRef.current) { colRef.current = n; setCol(n); playSfx("nav", "arcade"); rumble(0.1, 0.2, 40); }
      else if (dx < 0) { rowRef.current = 0; setRow(0); playSfx("back", "arcade"); rumble(0.1, 0.2, 40); }
      return;
    }

    // CONTENT focused (other tabs): left/right walks the rail; left at the edge goes back to the sidebar.
    if (dx !== 0) {
      // PlayStation draws from the PS5 tile list, not the seeded LIB rails.
      const g = TABS[tabRef.current].key === "playstation"
        ? psTilesRef.current
        : LIB[TABS[tabRef.current].key] ?? [];
      if (!g.length) { if (dx < 0) { rowRef.current = 0; setRow(0); rumble(0.1, 0.2, 40); } return; }
      const n = Math.max(0, Math.min(g.length - 1, colRef.current + dx));
      const bank = bankFor(TABS[tabRef.current].key);
      if (n !== colRef.current) { colRef.current = n; setCol(n); playSfx("nav", bank); rumble(0.1, 0.2, 40); }
      else if (dx < 0) { rowRef.current = 0; setRow(0); playSfx("back", bank); rumble(0.1, 0.2, 40); }
    }
  }, [rumble, enterRail, bankFor, endIntro]);

  // Real launch: hand the appid to Steam. The overlay reports what actually
  // happened — if Steam refuses, we say so rather than pretending it started.
  const launchGame = useCallback((g: Game) => {
    if (launchRef.current !== null) return;
    launchRef.current = g.name; setLaunching(g.name); setLaunchVia("Steam"); showPrompt(null);
    playSfx("launch", "arcade"); duck(); rumble(0.6, 0.8, 220);
    handOff();
    fetch("/api/arcade/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appid: g.appid }),
    })
      .then((r) => r.json())
      .then((d) => { if (!d?.ok) throw new Error(d?.error || "Steam didn't accept the launch"); return d; })
      .then((d) => {
        const waiting = launchRef.current === g.name;
        if (waiting) { launchRef.current = null; setLaunching(null); }
        loadShelf();
        if (d.state !== "unconfirmed") return;
        handoffRef.current = false;
        if (waiting) showPrompt({ kind: "note", title: `${g.name} hasn't started yet`, msg: "Steam has it, but the game isn't running. Check Steam: it may be updating or asking you something." });
      })
      .catch((e) => {
        launchRef.current = null; setLaunching(null);
        handoffRef.current = false;   // nothing took the screen, so Arcade keeps it
        showPrompt({ kind: "fail", title: `${g.name} didn't start`, msg: String(e?.message || e), yes: { label: "Try again", run: () => launchGame(g) } });
      });
  }, [duck, rumble, handOff, showPrompt, loadShelf]);

  const pickCc = useCallback((id: string) => {
    if (id === "home") { toggleCc(false); setTabClamped(0, true); playSfx("select", "arcade"); return; }
    if (id === "music" || id === "sfx") { toggleAudio(id); playSfx("select"); return; }
    if (id === "sidebar") { toggleSidebar(); playSfx("select"); return; }
    if (id === "health") { toggleCc(false); openHealth(true); playSfx("select"); return; }
    if (id === "profile") { toggleCc(false); setShowProfile(true); playSfx("select"); return; }
    if (id === "friends") { toggleCc(false); setShowProfile(true); playSfx("select"); return; }
    if (id === "power") {
      // Only Remote Play is ours to stop; Sony exposes no remote power-off, so
      // the sequence says so at the end rather than implying the PS5 went down.
      playSfx("controlclose");
      toggleCc(false);
      setPowerResult(null);
      setPowering(true);
      fetch("/api/arcade/apps", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app: "psremote", action: "quit" }),
      })
        .then((r) => r.json())
        .then((d) => setPowerResult({ quit: !!d?.ok, wasRunning: !!d?.wasRunning, error: d?.ok ? null : d?.error }))
        .catch((e) => setPowerResult({ quit: false, wasRunning: false, error: String(e?.message ?? e) }));
      return;
    }
    playSfx("blocked");   // notifications / controller are readouts, not buttons
  }, [toggleCc, setTabClamped, openHealth, toggleAudio, toggleSidebar]);

  // Store ids carry their platform, so "installed" is a lookup in the real libraries.
  const steamOwned = (id: string) => libAll.find((g) => `steam:${g.appid}` === id);
  const xboxOwned = (id: string) => xbGamesAll.find((g) => g.installed && `xbox:${g.id}` === id);
  const storeInstalled = useCallback((id: string) => libAll.some((g) => `steam:${g.appid}` === id) || xbGamesAll.some((g) => g.installed && `xbox:${g.id}` === id), [libAll, xbGamesAll]);
  const playStoreItem = (id: string) => {
    const s = steamOwned(id), x = xboxOwned(id);
    storeDetailRef.current = null; setStoreDetail(null);
    if (s) launchGame(s); else if (x) launchXboxGame(x);
  };

  const select = useCallback(() => {
    if (introRef.current) { endIntro(); return; }
    if (promptRef.current) { answerPrompt(); return; }
    if (ccRef.current) { pickCc(ccChipsRef.current[ccFocusRef.current]?.id ?? ""); return; }
    if (healthRef.current) { healthApi.current?.select(); return; }
    if (launchRef.current === null && allRef.current) { playSfx("select", "arcade"); allApi.current?.select(); return; }
    if (trophiesRef.current) { trophyApi.current?.select(); return; }
    if (storeDetailRef.current) { storeApi.current?.select(); return; }
    if (psLibRef.current) {
      const g = libRefG.current[psLibFocusRef.current];
      if (!g?.conceptId) { playSfx("blocked"); return; }
      playSfx("select");
      window.open(`https://store.playstation.com/en-us/concept/${g.conceptId}`, "_blank", "noopener");
      return;
    }
    if (launchRef.current !== null) return;
    if (rowRef.current === 0) { enterRail(); return; }

    // HOME: resolve what the focus grid is pointing at.
    if (TABS[tabRef.current].key === "main") {
      const c = hcRef.current, r = hrRef.current, s = hsRef.current;
      if (c === 1) {
        if (r === 0) homeApi.current?.playFeatured(); else railGamesRef.current[s]?.run();
        return;
      } else if (c === 2) {
        if (r < COMMUNITY_N) { playSfx("select", "arcade"); homeApi.current?.openNews(r); return; }
        recentRef.current[r - COMMUNITY_N]?.run();              // Recently Played
        return;
      } else {
        if (r === 0) { setShowProfile(true); duck(); rumble(0.2, 0.3, 60); }
      }
      return;                                                   // friends — no action yet
    }

    if (TABS[tabRef.current].key === "playstation") {
      if (psDeepRef.current) { playSfx("select"); psCardOpenRef.current?.(psCardRef.current); return; }
      selectPsTile(colRef.current);
      return;
    }

    if (TABS[tabRef.current].key === "xbox") {
      // Achievements are a readout, not a button — nothing to open.
      if (xbDeepRef.current) { playSfx("blocked", "xbox"); return; }
      launchXbox(colRef.current);
      return;
    }

    if (TABS[tabRef.current].key === "store") { storeTabApi.current?.select(); return; }

    if (TABS[tabRef.current].key === "switch") {
      if (!swGamesRef.current[colRef.current]) { playSfx("blocked"); return; }
      playSfx("select", "switch"); bootSwitch(colRef.current);
      return;
    }

    // PS3 (XMB) handles Enter/select itself and boots via the onSelect prop.
    if (TABS[tabRef.current].key === "ps3") return;

    if (TABS[tabRef.current].key === "roms") {
      if (!ps1GamesRef.current[colRef.current]) { playSfx("blocked"); return; }
      playSfx("select", "arcade"); bootPs1(colRef.current);
      return;
    }

    const g = LIB[TABS[tabRef.current].key] ?? [];
    const title = g[colRef.current];
    if (!title) return;
    playSfx("select", bankFor(TABS[tabRef.current].key));
    launchRef.current = title; setLaunching(title); duck(); rumble(0.6, 0.8, 220);
    window.setTimeout(() => { launchRef.current = null; setLaunching(null); }, 2400);
  }, [duck, rumble, launchGame, selectPsTile, launchXbox, endIntro, enterRail, bankFor, bootSwitch, bootPs1, answerPrompt]);

  // Arcade is its own app: backing out of a section lands on Arcade's Home, never on
  // whatever page came before it.
  const goHome = useCallback(() => {
    if (tabRef.current !== 0) setTabClamped(0, true);
  }, [setTabClamped]);

  const back = useCallback(() => {
    if (introRef.current) { endIntro(); return; }
    if (promptRef.current) { showPrompt(null); playSfx("back", "arcade"); return; }
    if (ccRef.current) { toggleCc(false); return; }
    if (healthRef.current) { openHealth(false); playSfx("back", "arcade"); return; }
    if (launchRef.current === null && allRef.current) { playSfx("back", "arcade"); if (!allApi.current?.back()) openAll(false); return; }
    if (trophiesRef.current) { openTrophies(false); playSfx("back"); return; }
    if (storeDetailRef.current) {
      playSfx("back", "arcade");
      if (!storeApi.current?.back()) setStoreDetail(null);
      return;
    }
    // Was psSfx(), so Ⓑ only spoke on the PlayStation tab and every other skin
    // backed out in silence. Each tab now backs out in its own voice.
    playSfx("back", bankFor(TABS[tabRef.current].key));
    if (psLibRef.current) { psLibRef.current = false; setPsLib(false); return; }
    if (profileRef.current) { setShowProfile(false); return; }
    if (launchRef.current !== null) { launchRef.current = null; setLaunching(null); return; }
    // On a console tab, Ⓑ climbs out of the lower row before it leaves the arcade.
    if (psDeepRef.current) { psDeepRef.current = false; setPsDeep(false); return; }
    if (xbDeepRef.current) { xbDeepRef.current = false; setXbDeep(false); return; }
    if (TABS[tabRef.current].key === "store" && storeTabApi.current?.back()) return;
    goHome();
  }, [goHome, bankFor, endIntro, showPrompt, openHealth, openTrophies, openAll, toggleCc]);

  useEffect(() => {
    let raf = 0;
    const prev = { l: false, r: false, u: false, d: false, a: false, b: false, y: false, lb: false, rb: false, ps: false };
    // Hold-to-repeat for the d-pad/stick: fire on press, then again after an
    // initial delay at a steady rate — so holding left/right keeps scrolling
    // instead of stepping one tile per press. `rep[key]` is the next-allowed
    // fire time (0 = not currently held).
    const rep = { l: 0, r: 0, u: 0, d: 0 };
    const HOLD_DELAY = 340, HOLD_RATE = 90;
    const loop = (t: number) => {
      // Handed off to a game — the pad is the game's now. Keep the RAF alive so
      // we pick straight back up when Arcade has the machine again.
      if (awayRef.current) { raf = requestAnimationFrame(loop); return; }
      const pads = navigator.getGamepads?.() ?? [];
      let gp: Gamepad | null = null; for (const p of pads) { if (p) { gp = p; break; } }
      if (gp) {
        const bt = (i: number) => !!gp!.buttons[i]?.pressed;
        const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
        const l = bt(14) || ax < -0.55, r = bt(15) || ax > 0.55, u = bt(12) || ay < -0.55, d = bt(13) || ay > 0.55;
        const a = bt(0), b = bt(1), y = bt(3), lb = bt(4), rb = bt(5), ps = bt(16);
        if (ps && !prev.ps) { toggleCc(); Object.assign(prev, { l, r, u, d, a, b, lb, rb, ps }); raf = requestAnimationFrame(loop); return; }
        if (ccRef.current) {
          // Control Center swallows input while it's up.
          if (l && !prev.l) { const n = Math.max(0, ccFocusRef.current - 1); ccFocusRef.current = n; setCcFocus(n); playSfx("nav"); }
          if (r && !prev.r) { const n = Math.min(ccChipsRef.current.length - 1, ccFocusRef.current + 1); ccFocusRef.current = n; setCcFocus(n); playSfx("nav"); }
          if (a && !prev.a) select();
          if (b && !prev.b) toggleCc(false);
          Object.assign(prev, { l, r, u, d, a, b, lb, rb, ps });
          raf = requestAnimationFrame(loop);
          return;
        }
        const dir = (held: boolean, k: "l" | "r" | "u" | "d", dx: number, dy: number) => {
          if (!held) { rep[k] = 0; return; }
          if (!rep[k]) { rep[k] = t + HOLD_DELAY; move(dx, dy); return; }
          if (t >= rep[k]) { rep[k] = t + HOLD_RATE; move(dx, dy); }
        };
        dir(l, "l", -1, 0);
        dir(r, "r", 1, 0);
        dir(u, "u", 0, -1);
        dir(d, "d", 0, 1);
        if (a && !prev.a) select();
        if (b && !prev.b) back();
        if (y && !prev.y && allRef.current && !promptRef.current) allApi.current?.menu();
        if (lb && !prev.lb) shoulder(-1);
        if (rb && !prev.rb) shoulder(1);
        Object.assign(prev, { l, r, u, d, a, b, y, lb, rb, ps });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [move, select, back, shoulder, toggleCc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (awayRef.current) return;
      // Typing in a box (the PSN token) must not steer the Arcade.
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      const k = e.key;
      if (k === "ArrowRight") { e.preventDefault(); move(1, 0); }
      else if (k === "ArrowLeft") { e.preventDefault(); move(-1, 0); }
      else if (k === "ArrowDown") { e.preventDefault(); move(0, 1); }
      else if (k === "ArrowUp") { e.preventDefault(); move(0, -1); }
      else if (k === "Enter" || k === " ") { e.preventDefault(); select(); }
      else if (k === "Escape" || k === "Backspace") { e.preventDefault(); back(); }
      else if (k === "m" && allRef.current) allApi.current?.menu();
      else if (k === "/") {
        e.preventDefault();
        if (promptRef.current || healthRef.current || ccRef.current || trophiesRef.current || storeDetailRef.current) return;
        // In the Store, search the stores; anywhere else, search the games you have.
        if (TABS[tabRef.current].key === "store" && !allRef.current) storeTabApi.current?.search(); else openAll(true);
      }
      else if (k === "b" && !e.ctrlKey && !e.metaKey) toggleSidebar();
      else if (k === "c" && !e.ctrlKey && !e.metaKey) toggleCc();
      else if (k === "]" || k === "e") shoulder(1);
      else if (k === "[" || k === "q") shoulder(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, select, back, shoulder, toggleCc, openAll, toggleSidebar]);

  // Touch: a horizontal finger-swipe scrolls through the games with real fling
  // momentum — it feeds the same move() engine the d-pad and arrows use, so it
  // works on every tab (the rails, PS3's column, and the Home grid all step on
  // dx). Axis-locked: a vertical drag is left to native scrolling so the page
  // can still pan, and touches that begin on a natively-scrolling element (the
  // Switch rail, a dock panel) keep their own finger-scroll. On release the last
  // velocity coasts and decelerates, so a flick glides across many games.
  useEffect(() => {
    let x0 = 0, y0 = 0, lastX = 0, axis: "h" | "v" | null = null, on = false;
    let velX = 0, rawX = 0, rawT = 0, glideRaf = 0;
    const STEP = 46; // px of travel per game stepped
    const stepBy = (px: number, carry: number) => {
      const total = px + carry;
      const steps = Math.trunc(total / STEP);
      for (let i = 0; i < Math.abs(steps); i++) move(steps > 0 ? -1 : 1, 0); // drag right → previous, left → next
      return total - steps * STEP; // leftover carried to next frame
    };
    const start = (e: TouchEvent) => {
      if (glideRaf) { cancelAnimationFrame(glideRaf); glideRaf = 0; }
      if (awayRef.current || e.touches.length !== 1) { on = false; return; }
      const t = e.target as HTMLElement | null;
      if (t?.closest("[data-arcade-chrome], .ns-rail, .ns-pop, input, textarea, select, [data-native-scroll]")) { on = false; return; }
      on = true; axis = null; velX = 0;
      x0 = lastX = rawX = e.touches[0].clientX; y0 = e.touches[0].clientY;
      rawT = e.timeStamp;
    };
    const onMove = (e: TouchEvent) => {
      if (!on || e.touches.length !== 1) return;
      const x = e.touches[0].clientX, y = e.touches[0].clientY;
      if (!axis) {
        if (Math.abs(x - x0) < 8 && Math.abs(y - y0) < 8) return;
        axis = Math.abs(x - x0) > Math.abs(y - y0) ? "h" : "v";
        lastX = rawX = x; rawT = e.timeStamp;
      }
      if (axis !== "h") return; // vertical → native scroll/pan
      e.preventDefault();
      const dt = e.timeStamp - rawT;
      if (dt > 0) { const v = (x - rawX) / dt; velX = velX * 0.7 + v * 0.3; rawX = x; rawT = e.timeStamp; }
      lastX = x - stepBy(x - lastX, 0);
    };
    const end = () => {
      if (!on) return;
      on = false;
      const wasH = axis === "h"; axis = null;
      // Fling: coast at the release velocity, decelerating, stepping games as the
      // virtual travel accrues — a flick glides, a slow drag just stops.
      if (!wasH || Math.abs(velX) < 0.35) return;
      let speed = velX; // px/ms, signed
      let carry = 0;
      const tick = () => {
        speed *= 0.9;
        carry = stepBy(speed * 16, carry); // ~16ms/frame of virtual travel
        if (Math.abs(speed) > 0.04) glideRaf = requestAnimationFrame(tick);
        else glideRaf = 0;
      };
      glideRaf = requestAnimationFrame(tick);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
    return () => {
      if (glideRaf) cancelAnimationFrame(glideRaf);
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, [move]);

  const ready = { blocked: null, kind: "game" as const, note: null };
  const noRemote = psRemote === false ? "Remote Play isn't installed" : null;
  const everyGame: Omit<AnyGame, "favorite" | "hidden" | "lastPlayed" | "lastError" | "originalName">[] = [
    ...libAll.map((g) => ({ key: `steam:${g.appid}`, name: g.name, platform: "Steam", art: g.header, ...ready, run: () => launchGame(g) })),
    ...xbGamesAll.map((g) => ({ key: `xbox:${g.id}`, name: g.name, platform: "Xbox", art: g.art, ...ready, ...(g.installed ? {} : { kind: "store" as const, note: "Opens the Microsoft Store" }), run: () => launchXboxGame(g) })),
    ...swGamesAll.map((g) => ({ key: `switch:${g.id}`, name: g.name, platform: g.platform === "wiiu" ? "Wii U" : "Switch", art: g.art, ...ready, blocked: g.blocked ?? null, run: () => bootEmu("switch", g.platform === "wiiu" ? "Cemu" : "Ryujinx", g.id, g.name) })),
    ...ps1GamesAll.map((g) => ({ key: `ps1:${g.id}`, name: g.name, platform: "PS1", art: g.art, ...ready, blocked: g.blocked ?? null, run: () => launchPs1(g.id, g.name) })),
    ...ps2GamesAll.map((g) => ({ key: `ps2:${g.id}`, name: g.name, platform: "PS2", art: g.art, ...ready, blocked: g.blocked ?? null, run: () => launchPs2(g.id, g.name) })),
    ...ps3GamesAll.map((g) => ({ key: `ps3:${g.id}`, name: g.name, platform: "PS3", art: g.art, ...ready, blocked: g.blocked ?? null, run: () => bootEmu("ps3", "RPCS3", g.id, g.name) })),
    ...psnRaw.filter((g) => g.kind !== "app").map((g) => ({ key: `psn:${g.id}`, name: g.name, platform: g.platform, art: g.image, ...ready, note: "Opens Remote Play", blocked: noRemote, run: launchRemotePlay })),
  ];
  // Arcade's own history, plus what Steam already knew. The newest entry decides whether
  // the last try worked; the newest success decides when it was last played.
  const played = new Map<string, number>(libAll.map((g) => [`steam:${g.appid}`, g.lastPlayed]));
  const failed = new Map<string, string | null>();
  for (const h of shelf.history) {
    if (!failed.has(h.key)) failed.set(h.key, h.ok ? null : h.error ?? "It didn't start.");
    if (h.ok) played.set(h.key, Math.max(played.get(h.key) ?? 0, h.at));
  }
  const allGames: AnyGame[] = everyGame
    .map((g) => ({ ...g, name: shelf.names[g.key] ?? g.name, originalName: shelf.names[g.key] ? g.name : null }))
    // A blocked game says why instead of trying and failing.
    .map((g) => (g.blocked ? { ...g, run: () => showPrompt({ kind: "note", title: `${g.name} can't start yet`, msg: `${g.blocked}.` }) } : g))
    .map((g) => ({ ...g, favorite: shelf.favorites.includes(g.key), hidden: shelf.hidden.includes(g.key), lastPlayed: played.get(g.key) ?? 0, lastError: failed.get(g.key) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Home's rail: favorites from any console first, then the rest of Steam, newest played first.
  const homeRail: AnyGame[] = [
    ...allGames.filter((g) => g.favorite && !g.hidden),
    ...lib.flatMap((s) => allGames.find((g) => g.key === `steam:${s.appid}` && !g.favorite) ?? []),
  ];
  const recent = allGames.filter((g) => g.lastPlayed && !g.hidden).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, HOME_RECENT_N);
  useEffect(() => { railGamesRef.current = homeRail; recentRef.current = recent; });
  const playedWeek = allGames.filter((g) => g.lastPlayed > Date.now() / 1000 - 604800).length;

  const heroTitle = row === 1 && games[col] ? games[col] : active.name;
  const heroSub = active.key === "store"
    ? `${games.length} in the store · Ⓐ to view`
    : active.key === "roms"
    ? (games.length ? ((!ps1Bios && ps1Games.some((g) => g.system === "PS1")) ? `${games.length} games · PS1 needs a BIOS in the PS1 BIOS folder` : `${games.length} games · Ⓐ to play`) : "no games yet")
    : active.key === "playstation" && !games.length
    ? (psRemote === false ? "Remote Play isn't installed on this PC" : "Stream the PS5 straight to this machine")
    : games.length ? `${games.length} games · press Ⓐ to launch` : "no games yet";
  const railShift = -Math.max(0, col - 3) * 16.5; // vmin per tile+gap
  const romSystemByName = new Map(ps1Games.map((g) => [g.name, g.system] as const));

  return (
    <div id="arcade-root" data-away={away ? "1" : "0"} className="fixed inset-0 select-none overflow-hidden" style={{ ["--rail" as string]: tucked ? "0vmin" : "10vmin", ["--accent" as string]: active.key === "ps3" ? "#bf7bff" : active.key === "switch" ? "#ff5a66" : active.color, fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", color: "#f4f4f5", background: "radial-gradient(ellipse at 22% -12%, rgba(255,255,255,0.055), transparent 58%), #0a0a0b" }}>
      {/* back hint */}

      {/* ── SIDEBAR ── */}
      {/* Tucked away, it comes back over the page when the pointer reaches the edge or the
          controller moves onto it, and the page doesn't shift underneath. */}
      <RailStyles />
      {tucked && (
        <button type="button" data-arcade-chrome className="rail-tab z-20" aria-label="Show sidebar" title="Show sidebar (B)" onMouseEnter={() => setPeek(true)} onClick={toggleSidebar}>
          <svg viewBox="0 0 12 24" width="70%" aria-hidden="true"><path d="m3 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      )}
      <div data-arcade-chrome data-shown={!tucked || peek || row === 0 ? "1" : "0"} data-over={tucked ? "1" : "0"} onMouseLeave={() => setPeek(false)}
        className="rail absolute bottom-0 left-0 top-0 z-20 flex w-[10vmin] flex-col items-center" style={{ paddingTop: "3.4vmin", paddingBottom: "3.2vmin" }}>
        {/* brand mark — pinned top */}
        <BrandMark size={3.4} />

        {/* section icons — vertically centred in the rail */}
        <div className="flex flex-1 flex-col items-center justify-center" style={{ gap: "1.15vmin" }}>
        {TABS.map((t, i) => {
          // `on` is where you ARE, `foc` is where the highlight is sitting — they
          // come apart while you scroll the rail without committing.
          const on = i === tab, foc = row === 0 && i === rail;
          return (
            <RailButton key={t.key} label={t.name} glow={t.key === "ps3" ? "#ffffff" : t.color} on={on} focus={foc} onClick={() => setTabClamped(i)}>
              {t.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.logo} alt="" className="object-contain" style={{ width: t.key === "ps3" ? "3.4vmin" : "2.5vmin", height: "2.5vmin", filter: "grayscale(1) brightness(1.8)" }} />
              ) : <svg viewBox="0 0 24 24" width="54%" height="54%" aria-hidden="true">{RAIL_ICONS[t.key]}</svg>}
            </RailButton>
          );
        })}
        </div>
        <div className="flex flex-none flex-col" style={{ gap: "1vmin" }}>
          <RailButton label={tucked ? "Keep sidebar open" : "Hide sidebar"} title={tucked ? "Keep sidebar open (B)" : "Hide sidebar (B)"} onClick={toggleSidebar}>
            <svg viewBox="0 0 24 24" width="54%" height="54%" aria-hidden="true">{tucked ? RAIL_ICONS.pin : RAIL_ICONS.tuck}</svg>
          </RailButton>
          {([["music", "music", "Music"], ["sfx", "sound", "Sounds"]] as const).map(([k, icon, label]) => (
            <RailButton key={k} label={label} title={`${label} ${audio[k] ? "on" : "off"}`} pressed={audio[k]} onClick={() => toggleAudio(k)}>
              <span className="relative block" style={{ opacity: audio[k] ? 1 : 0.6 }}><Icon name={icon} />{!audio[k] && <Slash />}</span>
            </RailButton>
          ))}
          <RailButton label="Arcade health" onClick={() => { openHealth(true); playSfx("select", "arcade"); }}>
            <svg viewBox="0 0 24 24" width="54%" height="54%" aria-hidden="true">{RAIL_ICONS.health}</svg>
          </RailButton>
        </div>
      </div>

      {audioBlocked && (
        <div className="fixed z-[60]" style={{
          bottom: "3vmin", right: "4vmin", padding: "1.2vmin 2vmin", borderRadius: "0.8vmin",
          background: "rgba(8,14,24,0.92)", border: "1px solid rgba(255,255,255,0.2)",
          fontSize: "1.4vmin", color: "#eef3f9",
        }}>
          Tap the screen or press any key to turn sound on — a controller can&apos;t unlock browser audio
        </div>
      )}

      {/* The 360 boot clip stays mounted for the life of the arcade so it is
          buffered before it is ever needed — mounting it on tab entry meant
          re-fetching 4 MB and staring at black while it arrived. */}
      <div className="fixed inset-0 z-50" style={{ background: "#000", display: intro === "xbox" ? "block" : "none" }}>
        <video ref={introVidRef} src="/arcade/nxe/intro.mp4" playsInline preload="auto"
          onPlaying={() => { introPlayingRef.current = true; setIntroReady(true); }}
          onEnded={endIntro} onError={endIntro}
          className="h-full w-full object-cover"
          style={{ opacity: introReady ? 1 : 0, transition: "opacity 140ms ease" }}
        />
      </div>

      <PsBootIntro open={intro === "ps"} onDone={endIntro} />
      <SwitchBootIntro open={intro === "switch"} onDone={endIntro} />

      <PowerSequence open={powering} result={powerResult} onDone={() => setPowering(false)} />

      <PsLibrary open={psLib} games={libGames} focus={psLibFocus}
        onFocus={(i) => { psLibFocusRef.current = i; setPsLibFocus(i); }}
        onOpen={(g) => {
          if (!g.conceptId) { playSfx("blocked"); return; }
          playSfx("select");
          window.open(`https://store.playstation.com/en-us/concept/${g.conceptId}`, "_blank", "noopener");
        }}
        onClose={() => { psLibRef.current = false; setPsLib(false); playSfx("back"); }} />

      {allOpen && <AllGames apiRef={allApi} games={allGames} startQuery={allQuery} onClose={() => openAll(false)}
        onFavorite={(g, on) => changeShelf({ op: "favorite", key: g.key, on })}
        onHide={(g, on) => changeShelf({ op: "hide", key: g.key, on })}
        onClearHistory={() => changeShelf({ op: "clear-history" })}
        onRename={(g, name) => changeShelf({ op: "rename", key: g.key, name })}
        onRescan={rescan} scanning={scanning} problems={Object.values(problems).filter((p): p is string => !!p)} />}

      <ControlCenter open={cc} slots={ccChips} focus={ccFocus}
        onFocus={(i) => { ccFocusRef.current = i; setCcFocus(i); }}
        onPick={pickCc} />

      {active.key === "playstation" ? (
        <PlayStationTab tiles={psTiles} col={col} focused={row === 1} busy={psRemoteBusy}
          onFocus={(i) => { if (colRef.current !== i || row !== 1) playSfx("nav", "ps"); colRef.current = i; setCol(i); setRow(1); }}
          onSelect={(i) => { colRef.current = i; setCol(i); setRow(1); selectPsTile(i); }}
          onLink={linkPsn} linkBusy={linkBusy} linkErr={linkErr}
          media={psMedia} onMedia={(m) => { if (m === psMedia) return; colRef.current = 0; setCol(0); setPsMedia(m); playSfx("tab"); }}
          mediaCount={psnApps.length}
          deep={psDeep} card={psCard} onCard={(i) => { psCardRef.current = i; setPsCard(i); }}
          installedIds={psInstalled} onToggleInstalled={toggleInstalled}
          openRef={psCardOpenRef}
          userName={psnMe?.onlineId ?? "Not signed in"} avatar={psnMe?.avatar ?? null}
          plus={!!psnMe?.plus} signedIn={!!psnMe} clock={clock} />
      ) : active.key === "xbox" ? (
        <XboxNxeTab games={xbGames} col={col} focused={row === 1} busy={xbBusy} cacheErr={xbCacheErr}
          onFocus={(i) => { colRef.current = i; setCol(i); setRow(1); }}
          onSelect={(i) => { colRef.current = i; setCol(i); setRow(1); launchXbox(i); }}
          deep={xbDeep} ach={xbAch} onAch={(i) => { if (xbAchRef.current !== i || row !== 1) playSfx("nav", "xbox"); xbAchRef.current = i; setXbAch(i); setRow(1); }}
          onSetDeep={(to) => { xbDeepRef.current = to; setXbDeep(to); xbAchRef.current = 0; setXbAch(0); setRow(1); playSfx("tab", "xbox"); rumble(0.1, 0.2, 40); }}
          me={xbMe} clock={clock} />
      ) : active.key === "switch" ? (
        <SwitchTab
          games={swGames}
          col={col} focused={row === 1} clock={clock}
          onFocus={(i) => { colRef.current = i; setCol(i); setRow(1); }}
          onSelect={(i) => { colRef.current = i; setCol(i); setRow(1); bootSwitch(i); }}
          onShop={() => { const i = TABS.findIndex((t) => t.key === "store"); if (i >= 0) setTabClamped(i); }}
          onExit={goHome} />
      ) : active.key === "ps3" ? (
        <Ps3XmbTab
          games={ps3TabGames}
          blocked={!!prompt || !!launching || health || cc || allOpen}
          col={col} focused={row === 1} clock={clock}
          onFocus={(i) => { colRef.current = i; setCol(i); setRow(1); }}
          onSelect={(i) => {
            colRef.current = i; setCol(i); setRow(1);
            const g = ps3TabGames[i];
            if (g?.needsBios) return;   // the row itself says what it needs
            if (g?.appid) { const lg = ps3SteamGames.find((x) => x.appid === g.appid); if (lg) launchGame(lg); }
            else if (g?.ps1Id) launchPs1(g.ps1Id, g.name);
            else if (g?.ps2Id) launchPs2(g.ps2Id, g.name);
            else bootPs3(i);
          }} />
      ) : active.key === "store" ? (
        <StoreTab apiRef={storeTabApi} rows={store} clock={clock} fresh={storeFresh} focused={row === 1}
          paused={!!storeDetail || allOpen || health || cc || !!prompt || !!launching || away} isInstalled={storeInstalled} onOpen={openStoreDetail}
          wishlist={shelf.wishlist} onWish={wish} />
      ) : active.key === "main" ? (
        <HomeTab apiRef={homeApi} rail={homeRail} recent={recent} lib={lib} disk={diskGames} playedWeek={playedWeek} onBrowse={browseAll} friends={friends} profile={profile} friendsFresh={friendsFresh} onRetryFriends={loadFriends} col={col} onPlay={select} onLaunch={launchGame} onOpenProfile={() => setShowProfile(true)} onSeeMore={() => { openAll(true); playSfx("select", "arcade"); }} focus={{ on: row === 1, c: hc, r: hr, s: hs }} />
      ) : (
      <>
      {/* hero */}
      <div className="absolute top-[14vmin] z-10 max-w-[54vw]" style={{ left: "calc(var(--rail) + 3vmin)" }}>
        <div className="text-[1.6vmin] font-bold tracking-[0.3em]" style={{ color: active.color }}>{active.name.toUpperCase()}</div>
        <div className="mt-[1vmin] text-[6vmin] font-extrabold leading-[1.05]" style={{ textShadow: "0 0.4vmin 2vmin rgba(0,0,0,0.5)" }}>{heroTitle}</div>
        <div className="mt-[1.4vmin] text-[1.6vmin] tracking-[0.14em] text-slate-400">{heroSub}</div>
      </div>

      {/* rail */}
      <div className="absolute bottom-[9vmin] right-0 z-10 h-[26vmin] overflow-hidden" style={{ left: "calc(var(--rail) + 3vmin)" }}>
        {games.length === 0 ? (
          <div className="flex h-full items-center pb-[4vmin] text-[1.8vmin] tracking-[0.1em] text-slate-500">{EMPTY_MSG[active.key] || "Nothing here yet."}</div>
        ) : (
          <div key={tab} className="flex h-full items-end gap-[2vmin] pb-[2vmin] transition-transform duration-300 ease-out" style={{ transform: `translateX(${railShift}vmin)` }}>
            {games.map((g, i) => {
              const foc = row === 1 && i === col;
              return (
                <BlurFade key={g} delay={i * 0.05} className="flex-none">
                  <button type="button" onClick={() => { colRef.current = i; setCol(i); if (row === 1 && i === col) select(); else setRow(1); }}
                    className="relative rounded-[1.4vmin] transition-transform duration-200 ease-out"
                    style={{ width: "14.5vmin", height: "21vmin", transform: foc ? "translateY(-2.4vmin) scale(1.12)" : "none", zIndex: foc ? 3 : 1 }}>
                    <div className="absolute inset-0 overflow-hidden rounded-[1.4vmin] border-2" style={{ background: cover(g, active.color), borderColor: foc ? active.color : "rgba(255,255,255,0.08)", boxShadow: foc ? `0 1.4vmin 4vmin rgba(0,0,0,0.55), 0 0 3.4vmin ${active.color}66` : "0 0.6vmin 2vmin rgba(0,0,0,0.4)" }}>
                      <div className="absolute inset-0" style={{ background: "linear-gradient(160deg, rgba(255,255,255,0.14), transparent 45%)" }} />
                      {active.key === "store" && STORE_PRICE[g] && (
                        <div className="absolute right-[0.8vmin] top-[0.8vmin] rounded-[0.7vmin] bg-black/65 px-[0.9vmin] py-[0.4vmin] text-[1.15vmin] font-bold" style={{ color: active.color, border: `1px solid ${active.color}66` }}>{STORE_PRICE[g]}</div>
                      )}
                      {active.key === "roms" && romSystemByName.get(g) && (
                        <div className="absolute right-[0.8vmin] top-[0.8vmin] rounded-[0.5vmin] px-[0.8vmin] py-[0.3vmin] text-[1.05vmin] font-extrabold tracking-[0.08em]" style={{ background: active.color, color: "#0a0710" }}>{romSystemByName.get(g)}</div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-[1vmin] text-left text-[1.35vmin] font-semibold" style={{ background: "linear-gradient(to top, rgba(0,0,0,0.85), transparent)" }}>{g}</div>
                    </div>
                    {foc && <BorderBeam colorFrom={active.color} colorTo="#4fe0ff" size={90} duration={5} borderWidth={2} />}
                  </button>
                </BlurFade>
              );
            })}
          </div>
        )}
      </div>
      </>
      )}


      {showProfile && (
        <ProfileView apiRef={profileApi} profile={profile} lib={libAll} fresh={profileFresh}
          hidden={shelf.offProfile} onHide={(key, on) => changeShelf({ op: "off-profile", key, on })} onRetry={loadProfile} onClose={() => setShowProfile(false)} onLaunch={launchGame} />
      )}

      {storeDetail && <StoreDetail key={storeDetail.id} item={storeDetail} installed={storeInstalled(storeDetail.id)} apiRef={storeApi}
        wished={shelf.wishlist.some((w) => w.id === storeDetail.id)} onWish={(on) => wish(storeDetail, on)}
        onPlay={() => playStoreItem(storeDetail.id)} onClose={() => setStoreDetail(null)} />}

      {trophies && <TrophyView apiRef={trophyApi} onClose={() => openTrophies(false)} />}

      {health && <HealthView apiRef={healthApi} onClose={() => openHealth(false)}
        onUnlinked={() => { setPsnMe(null); setPsnFriends(null); loadPsn(); loadPsnFriends(); }} />}

      {launching && (
        <div role="status" className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-[2vmin]" style={{ background: "rgba(10,10,11,0.93)" }}>
          <div className="h-[8vmin] w-[8vmin] animate-spin rounded-full border-[0.45vmin] border-white/12" style={{ borderTopColor: "#fafafa" }} />
          <div className="text-[1.6vmin] text-[#a1a1aa]">{`Waiting for ${launchVia} to start the game`}</div>
          <div className="text-[3.6vmin] font-bold">{launching}</div>
          <div className="text-[1.4vmin] text-[#a1a1aa]">Ⓑ to hide this</div>
        </div>
      )}

      {prompt && (
        <div role="alertdialog" aria-modal="true" aria-label={prompt.title} className="absolute inset-0 z-50 flex flex-col items-center justify-center text-center" style={{ background: "rgba(10,10,11,0.95)", padding: "0 14vmin" }}>
          <div className="text-[3.6vmin] font-bold">{prompt.title}</div>
          <div style={{ marginTop: "1.6vmin", fontSize: "2vmin", color: prompt.kind === "fail" ? "#fca5a5" : "#d4d4d8", maxWidth: "80vmin", lineHeight: 1.5 }}>{prompt.msg}</div>
          <div className="flex" style={{ marginTop: "3.4vmin", gap: "1.6vmin" }}>
            {prompt.yes && (
              <button type="button" onClick={answerPrompt} className="act-b act-main" style={{ padding: "1.2vmin 2.6vmin", borderRadius: "999px", fontSize: "1.8vmin", fontWeight: 700 }}>Ⓐ {prompt.yes.label}</button>
            )}
            <button type="button" onClick={() => showPrompt(null)} className="act-b act-side" style={{ padding: "1.2vmin 2.6vmin", borderRadius: "999px", fontSize: "1.8vmin", fontWeight: 700 }}>Ⓑ {prompt.kind === "ask" ? "Cancel" : "Close"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
