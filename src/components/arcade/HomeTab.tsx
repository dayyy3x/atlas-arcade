"use client";

// ATLAS ARCADE — HOME. Dark glass dashboard (black / grey / white), driven by
// REAL data: /api/arcade/library reads Steam's own appmanifests for the
// installed library, and all art is Steam's public CDN by appid. Featured
// auto-scrolls through the library and yields to the controller when the
// Trending rail is focused. Anything we can't actually measure (playtime) is
// NOT shown — the stats panel reports install size + counts, which are real.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePoll, REFRESH } from "@/lib/usePoll";
import ClockMark from "./ClockMark";
import GameBackdrop from "./GameBackdrop";
import type { AnyGame } from "./AllGames";

export type Game = {
  appid: string; name: string; sizeGb: number; lastPlayed: number;
  portrait: string; hero: string; header: string; logo: string;
};
export type Profile = { ok: boolean; persona?: string; accountName?: string; steamId?: string; avatar?: string | null };
export type Friend = { steamId: string; name: string; state: "online" | "offline" | "in-game"; status: string; avatar: string; profileUrl: string };
export type Alert = { id: string; kind: "update" | "downloading" | "paused" | "news"; title: string; detail: string; appid: string; capsule: string; ts: number; url?: string };
export type NewsItem = { appid: string; game: string; title: string; url: string; source: string; date: number; capsule: string };

// ── glass tokens ────────────────────────────────────────────────────
const PANEL = "rgba(255,255,255,0.045)";
const PANEL_HI = "rgba(255,255,255,0.075)";
const LINE = "rgba(255,255,255,0.09)";
const T1 = "#f4f4f5";
const T2 = "#c6c6ce";
const T3 = "#a9a9b3";

const fallback = (seed: string) => {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) & 0xffff;
  return `linear-gradient(150deg, hsl(220 6% ${16 + (h % 12)}%), hsl(220 8% ${5 + (h % 6)}%))`;
};
const img = (url: string, seed: string) => ({
  backgroundImage: `url("${url}"), ${fallback(seed)}`,
  backgroundSize: "cover",
  backgroundPosition: "center",
});
function ago(epoch: number): string {
  if (!epoch) return "never played";
  const s = Math.max(0, Date.now() / 1000 - epoch);
  const d = Math.floor(s / 86400);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hours ago`;
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 30) return `${Math.floor(d / 7)} wk ago`;
  return `${Math.floor(d / 30)} mo ago`;
}

function Ico({ d, s = 1.5 }: { d: string; s?: number }) {
  return <svg viewBox="0 0 24 24" className="flex-none fill-current" style={{ width: `${s}vmin`, height: `${s}vmin` }}><path d={d} /></svg>;
}
const I_SEARCH = "M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z";
const I_BELL = "M12 2a6 6 0 0 0-6 6v3.6l-1.7 3A1 1 0 0 0 5.2 16h13.6a1 1 0 0 0 .9-1.5l-1.7-3V8a6 6 0 0 0-6-6Zm0 20a3 3 0 0 0 3-3H9a3 3 0 0 0 3 3Z";
const I_CART = "M3 3h2.2l2.6 12h10l2.4-8H8m1 14a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z";
const I_MSG = "M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2Z";
const I_ARROW = "M8 4l8 8-8 8-1.4-1.4L13.2 12 6.6 5.4 8 4Z";

export const COMMUNITY_N = 2;   // Steam news rows rendered in the Community panel

// ── controller focus ────────────────────────────────────────────────
export const HOME_RECENT_N = 5;
const SPOTLIGHT_N = 8;

// Column 2 = Community + Recently Played (the "My Games" row group was removed
// 2026-08-07). Column 1 = hero Play + library rail (the Storage row was removed
// with it). Keeping these in sync with what's actually rendered is what stops
// the controller from focusing dead cells.
export const HOME_RIGHT_N = COMMUNITY_N + HOME_RECENT_N;
export const homeFarRows = (friendCount: number) => 1 + friendCount;   // row 0 = profile
export const homeCentreRow = (trendN: number) => [1, trendN];
/** What the controller needs from this screen: only Home knows what it is showing. */
/** An emulated game and the space it takes, for the Library card. */
export interface DiskGame { key: string; name: string; art: string | null; platform: string; bytes: number }

const CONSOLE_COLOR: Record<string, string> = { Steam: "#66c0f4", PS1: "#c3c9d4", PS2: "#4f6bd8", PS3: "#9aa8ff", Switch: "#e60012", "Wii U": "#00a7e1" };
const gb = (n: number) => (Math.round(n * 10) / 10).toLocaleString();

export interface HomeApi { playFeatured: () => void; openNews: (i: number) => void }
export type HomeFocus = { on: boolean; c: number; r: number; s: number };

// ── freshness tell ──────────────────────────────────────────────────
// The routes hand back { fetchedAt, ageMs, stale, source }. `stale` means
// last-known-good served AFTER a failed fetch — merely being inside a TTL is
// just cached and gets no tell. `at` is stamped client-side on receipt so the
// age keeps counting while the screen sits open; the server's ageMs is only
// ever a snapshot of how old the payload was when it left the box.
export type Fresh = { fetchedAt?: string; ageMs?: number; stale?: boolean; source?: "disk" | "web" | "mixed" };
export type Live = Fresh & { at: number };
export const live = (d: unknown): Live => {
  const f = (d ?? {}) as Fresh;
  return { fetchedAt: f.fetchedAt, ageMs: f.ageMs ?? 0, stale: !!f.stale, source: f.source, at: Date.now() };
};
export const shortAge = (ms: number) => {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
};
// One 30s tick, and ONLY while something is actually degraded — no idle timer
// running on a screen that's fine.
function useStaleClock(any: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!any) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [any]);
  return now;
}
// The whole tell: a hairline chip that says how old the data is and retries on
// click. Opacity/transform only — no blur, no animated shadow.
export function TellStyles() {
  return (
    <style jsx global>{`
      @keyframes axTellIn { from { opacity: 0; transform: translateY(0.35vmin) } to { opacity: 1; transform: none } }
      @keyframes axBreathe { 0%,100% { opacity: .35 } 50% { opacity: 1 } }
      .ax-tell { display: inline-flex; align-items: center; gap: 0.45vmin; flex: none;
                 padding: 0.22vmin 0.7vmin 0.22vmin 0.55vmin; border-radius: 999px;
                 font-size: 0.88vmin; line-height: 1.35; letter-spacing: .01em;
                 color: #a1a1aa; background: rgba(255,255,255,0.06);
                 border: 1px solid rgba(255,255,255,0.10); cursor: pointer;
                 animation: axTellIn .45s cubic-bezier(.2,.7,.3,1) both;
                 transition: background .16s ease, color .16s ease, transform .16s ease; }
      .ax-tell:hover:not(:disabled) { background: rgba(255,255,255,0.13); color: #f4f4f5; transform: translateY(-0.12vmin); }
      .ax-tell:active:not(:disabled) { transform: scale(.96); }
      .ax-tell:disabled { cursor: default; }
      .ax-tell-dot { width: 0.5vmin; height: 0.5vmin; border-radius: 999px; flex: none;
                     background: currentColor; animation: axBreathe 2.6s ease-in-out infinite; }
      .ax-tell-busy .ax-tell-dot { animation-duration: .7s; }
    `}</style>
  );
}
export function Tell({ f, now, onRetry, busy }: { f?: Live | null; now: number; onRetry?: () => void; busy?: boolean }) {
  if (!f?.stale) return null;
  const age = (f.ageMs ?? 0) + Math.max(0, now - f.at);
  return (
    <button type="button" onClick={onRetry} disabled={!onRetry || busy}
      className={`ax-tell${busy ? " ax-tell-busy" : ""}`}
      title={`Steam didn't answer — showing the last good data from ${shortAge(age)} ago.${onRetry ? " Click to retry." : ""}`}>
      <span className="ax-tell-dot" />
      {busy ? "retrying" : `as of ${shortAge(age)}`}
    </button>
  );
}
// Content served from a failed fetch sits back a touch. One property, one node.
const dim = (f?: Live | null): React.CSSProperties => (f?.stale ? { opacity: 0.62, transition: "opacity .45s ease" } : { transition: "opacity .45s ease" });

function Panel({ children, className = "", pad = "1.75vmin", onClick, style }: { children: React.ReactNode; className?: string; pad?: string; onClick?: () => void; style?: React.CSSProperties }) {
  return (
    <div onClick={onClick} className={`ax-glass rounded-[1.9vmin] ${className}`} style={{ padding: pad, ...style }}>
      {children}
    </div>
  );
}
function SectionHead({ title, action, right, onAction }: { title: string; action?: string; right?: React.ReactNode; onAction?: () => void }) {
  return (
    <div className="mb-[1vmin] flex items-baseline justify-between gap-[0.8vmin]">
      <div className="text-[1.75vmin] font-semibold" style={{ color: T1 }}>{title}</div>
      {right}
      {action && <div onClick={onAction} role={onAction ? "button" : undefined} className={`flex items-center gap-[0.4vmin] text-[1.2vmin] ${onAction ? "ax-i cursor-pointer" : ""}`} style={{ color: T2 }}>{action}<Ico d={I_ARROW} s={1.1} /></div>}
    </div>
  );
}

export default function HomeTab({ apiRef, rail, recent, lib, disk = [], playedWeek = 0, onBrowse, friends, profile, friendsFresh, onRetryFriends, col, onPlay, onLaunch, onOpenProfile, onSeeMore, focus }: { apiRef: RefObject<HomeApi | null>; rail: AnyGame[]; recent: AnyGame[]; lib: Game[]; disk?: DiskGame[]; playedWeek?: number; onBrowse?: (query: string) => void; friends: Friend[]; profile: Profile | null; friendsFresh?: Live | null; onRetryFriends?: () => void; col: number; onPlay: () => void; onLaunch: (g: Game) => void; onOpenProfile: () => void; onSeeMore?: () => void; focus: HomeFocus }) {
  // Real Steam account + real Steam news for the installed games.
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsFresh, setNewsFresh] = useState<Live | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [alertsFresh, setAlertsFresh] = useState<Live | null>(null);
  const [actionable, setActionable] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const loadNews = useCallback(async () => {
    setBusy((b) => ({ ...b, news: true }));
    try {
      const d = await (await fetch("/api/arcade/news", { cache: "no-store" })).json();
      if (Array.isArray(d?.items)) setNews(d.items);
      setNewsFresh(live(d));
    } catch { /* keep whatever we already have on screen */ }
    setBusy((b) => ({ ...b, news: false }));
  }, []);
  const loadAlerts = useCallback(async () => {
    setBusy((b) => ({ ...b, alerts: true }));
    try {
      const d = await (await fetch("/api/arcade/notifications", { cache: "no-store" })).json();
      if (Array.isArray(d?.alerts)) { setAlerts(d.alerts); setActionable(d.actionable ?? 0); }
      setAlertsFresh(live(d));
    } catch { /* ditto */ }
    setBusy((b) => ({ ...b, alerts: false }));
  }, []);
  useEffect(() => { loadNews(); loadAlerts(); }, [loadNews, loadAlerts]);
  // Download/update alerts move on their own; news barely does.
  usePoll(loadAlerts, REFRESH.alerts);
  usePoll(loadNews, REFRESH.news);

  // Anything degraded gets one shot at recovering on its own, two minutes out —
  // deliberately slow, because hammering Steam is what causes the throttle.
  const anyStale = !!(newsFresh?.stale || alertsFresh?.stale || friendsFresh?.stale);
  const now = useStaleClock(anyStale);
  useEffect(() => {
    if (!newsFresh?.stale && !alertsFresh?.stale) return;
    const t = setTimeout(() => { if (newsFresh?.stale) loadNews(); if (alertsFresh?.stale) loadAlerts(); }, 120000);
    return () => clearTimeout(t);
  }, [newsFresh?.stale, newsFresh?.at, alertsFresh?.stale, alertsFresh?.at, loadNews, loadAlerts]);

  // Featured rotates through what the player has ACTUALLY played recently — the
  // library arrives sorted by last-played, so the first slice is the real
  // recency order. Crawling all 45 meant most of the rotation was games he'd
  // never opened. Anything never launched is skipped entirely.
  const railFocused = focus.on && focus.c === 1 && focus.r === 1;
  const spotlight = useMemo(() => {
    const played = lib.filter((g) => g.lastPlayed > 0).slice(0, SPOTLIGHT_N);
    return played.length ? played : lib.slice(0, SPOTLIGHT_N);
  }, [lib]);
  const [spot, setSpot] = useState(0);
  useEffect(() => {
    if (spotlight.length < 2 || railFocused) return;
    const t = setInterval(() => setSpot((s) => (s + 1) % spotlight.length), 7000);
    return () => clearInterval(t);
  }, [spotlight.length, railFocused]);

  // The hero shows the focused card, or the rotating pick. Steam games bring their own
  // wide art and details; games from other consoles show what they have.
  const steamOf = (key?: string) => lib.find((g) => `steam:${g.appid}` === key);
  const detailOf = (g: AnyGame) => { const s = steamOf(g.key); return s ? `${s.sizeGb} GB · ${ago(s.lastPlayed)}` : g.platform; };
  const spotIdx = spot % Math.max(1, spotlight.length);
  // With no Steam games to rotate through, the first card stands in.
  const picked = railFocused ? rail[col] : spotlight.length ? undefined : rail[0];
  const steamPick = picked ? steamOf(picked.key) : spotlight[spotIdx];
  const featured = steamPick
    ? { key: steamPick.appid, name: steamPick.name, art: steamPick.hero, tint: `/api/arcade/steamart?app=${steamPick.appid}&kind=blur`, detail: `${steamPick.sizeGb} GB installed · played ${ago(steamPick.lastPlayed)}`, run: () => onLaunch(steamPick) }
    : picked ? { key: picked.key, name: picked.name, art: picked.art ?? "", tint: picked.art ?? "", detail: picked.platform, run: picked.run } : null;
  useEffect(() => {
    apiRef.current = {
      playFeatured: () => featured?.run(),
      openNews: (i) => { const u = news[i]?.url; if (u) window.open(u, "_blank", "noopener"); },
    };
    return () => { apiRef.current = null; };
  });
  const shift = -Math.max(0, col - 2) * 20.5;
  const totalGb = lib.reduce((s, g) => s + g.sizeGb, 0);
  // Everything installed on this PC, from every console, in the same units Steam uses.
  const installs = [
    ...lib.map((g) => ({ key: `steam:${g.appid}`, name: g.name, platform: "Steam", gb: g.sizeGb, icon: g.portrait, tint: `/api/arcade/steamart?app=${g.appid}&kind=blur` })),
    ...disk.map((d) => ({ key: d.key, name: d.name, platform: d.platform, gb: d.bytes / 1024 ** 3, icon: d.art ?? "", tint: d.art ?? "" })),
  ];
  const allGb = installs.reduce((s, g) => s + g.gb, 0);
  const consoles = Object.entries(installs.reduce<Record<string, number>>((m, g) => ({ ...m, [g.platform]: (m[g.platform] ?? 0) + g.gb }), {}))
    .map(([name, size]) => ({ name, gb: size, color: CONSOLE_COLOR[name] ?? T2 })).sort((a, b) => b.gb - a.gb);
  const biggest = [...installs].sort((a, b) => b.gb - a.gb).slice(0, 3);
  const maxGb = biggest[0]?.gb || 1;

  const F = (c: number, r: number, s = 0) => focus.on && focus.c === c && focus.r === r && focus.s === s;
  const fx = (c: number, r: number, s = 0, base = "ax-i") => `${base}${F(c, r, s) ? " ax-foc" : ""}`;

  // Friends column: row 0 is the profile card, so friend N sits at row N+1.
  const friendListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus.on || focus.c !== 3 || focus.r < 1) return;
    const el = friendListRef.current?.children[focus.r - 1] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focus.on, focus.c, focus.r]);

  if (!featured) {
    return (
      <div className="absolute bottom-0 right-0 top-0 z-10 grid place-items-center" style={{ left: "var(--rail)", color: T3, fontSize: "1.4vmin" }}>
        Reading your library…
      </div>
    );
  }

  return (
    <div className="absolute bottom-0 right-0 top-0 z-10 flex" style={{ left: "var(--rail)", color: T1, gap: "1.6vmin", padding: "2.2vmin 2.2vmin 2.4vmin",
      }}>
      <GameBackdrop art={featured.tint} />
      <style jsx global>{`
        .ax-i { transition: transform .16s cubic-bezier(.2,.7,.3,1), background .16s ease,
                            box-shadow .16s ease, border-color .16s ease, filter .16s ease; }
        .ax-i:hover { transform: translateY(-0.22vmin) scale(1.05); filter: brightness(1.12); }
        .ax-i:active { transform: scale(0.97); }
        /* Frosted-glass premium surface (make the arcade look more
           glass/premium). Gradient sheen + bright hairline + top highlight read as glass
           even over the dark bg; a MODERATE backdrop-blur frosts whatever's behind. Blur
           is GPU-costly + has bitten Arcade before, so it lives on the panels, not every chip. */
        .ax-glass { background: linear-gradient(180deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.035) 100%);
                    border: 1px solid rgba(255,255,255,0.16);
                    backdrop-filter: blur(18px) saturate(1.4);
                    -webkit-backdrop-filter: blur(18px) saturate(1.4);
                    box-shadow: inset 0 1px 0 rgba(255,255,255,0.17), inset 0 0 2vmin rgba(255,255,255,0.02), 0 1.6vmin 3.4vmin rgba(0,0,0,0.42); }
        .ax-card { transition: transform .2s cubic-bezier(.2,.7,.3,1), box-shadow .2s ease, border-color .2s ease; }
        .ax-card:hover { transform: translateY(-0.5vmin); box-shadow: 0 1.4vmin 3.4vmin rgba(0,0,0,.65); border-color: rgba(255,255,255,.4) !important; }
        .ax-row { transition: background .16s ease, transform .16s ease, box-shadow .16s ease; }
        .ax-row:hover { background: rgba(255,255,255,.08); transform: translateX(0.25vmin); }
        /* Controller focus has to read from across the room. Bold accent ring +
           a solid inner ring so it survives on bright cover art + a wide glow.
           the old thin white outline was hard to see on a pad. */
        .ax-foc { position: relative; z-index: 6;
                  outline: 0.34vmin solid #c39bff; outline-offset: 0.32vmin; }
        .ax-card.ax-foc { transform: translateY(-0.55vmin) scale(1.02); }
        .ax-row.ax-foc { background: rgba(168,109,255,.16); transform: translateX(0.25vmin); }
        @keyframes axFade { from { opacity: 0 } to { opacity: 1 } }
        /* Pad-driven lists scroll themselves — a visible bar would just be
           furniture on a screen you drive with a controller. */
        .ax-scroll { scrollbar-width: none; }
        .ax-scroll::-webkit-scrollbar { width: 0; height: 0; }
      `}</style>
      <TellStyles />

      {/* ══ CENTER ══ */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" style={{ gap: "1.6vmin" }}>
        {/* greeting + search */}
        <div className="flex flex-none items-center gap-[1.4vmin]">
          <div className="text-[1.9vmin] font-semibold">Good Evening, <span style={{ color: T2 }}>{profile?.persona ?? "player"}</span></div>
          <button type="button" onClick={onSeeMore} title="Search (press /)" className="ax-glass ax-i ml-auto flex items-center rounded-full" style={{ gap: "1vmin", padding: "0.85vmin 1.5vmin", width: "26vmin", cursor: "pointer" }}>
            <span style={{ color: T2 }}><Ico d={I_SEARCH} s={1.5} /></span>
            <span className="text-[1.3vmin]" style={{ color: T2 }}>Search all games</span>
          </button>
          <div className="ax-glass grid h-[3.4vmin] w-[3.4vmin] flex-none place-items-center rounded-full" style={{ color: T2 }}>
            <Ico d={I_CART} s={1.6} />
          </div>
          <button type="button" onClick={() => setShowNotifs((v) => !v)}
            className="ax-glass ax-i relative grid h-[3.4vmin] w-[3.4vmin] flex-none place-items-center rounded-full"
            style={{ color: T2, ...(showNotifs ? { background: PANEL_HI, borderColor: "rgba(255,255,255,0.45)" } : {}) }}>
            <Ico d={I_BELL} s={1.6} />
            {actionable > 0 && (
              <span style={{ position: "absolute", top: "-0.3vmin", right: "-0.3vmin", minWidth: "1.6vmin", height: "1.6vmin", padding: "0 0.3vmin", borderRadius: "999px", background: "#fafafa", color: "#0b0b0d", fontSize: "0.95vmin", fontWeight: 700, lineHeight: "1.6vmin", textAlign: "center" }}>{actionable}</span>
            )}
          </button>
        </div>

        {/* notifications — real Steam state (updates / downloads) + announcements */}
        {showNotifs && (
          <div className="absolute z-50 flex flex-col" style={{
            top: "7.2vmin", right: "2.2vmin", width: "40vmin", maxHeight: "56vmin",
            borderRadius: "1.6vmin", background: "rgba(14,14,17,0.98)",
            border: `1px solid rgba(255,255,255,0.14)`, boxShadow: "0 2vmin 5vmin rgba(0,0,0,0.7)",
            padding: "1.5vmin", overflow: "hidden",
          }}>
            <div className="flex flex-none items-center" style={{ justifyContent: "space-between", marginBottom: "1.1vmin" }}>
              <span className="font-semibold" style={{ fontSize: "1.45vmin" }}>Notifications</span>
              <span className="flex items-center" style={{ gap: "0.7vmin", fontSize: "1vmin", color: T3 }}>
                {actionable > 0 ? `${actionable} need${actionable === 1 ? "s" : ""} action` : "nothing pending"}
                <Tell f={alertsFresh} now={now} onRetry={loadAlerts} busy={busy.alerts} />
              </span>
            </div>

            {/* mixed source: the update alerts are disk-fresh, only the announcement
                half can go stale — so say which half we couldn't reach. */}
            {alertsFresh?.stale && (
              <div style={{ fontSize: "1vmin", color: T3, marginBottom: "0.8vmin", lineHeight: 1.4 }}>
                Update state is current. Steam announcements couldn&apos;t be reached — this list may be short.
              </div>
            )}

            {!alerts.length && (
              <div style={{ fontSize: "1.15vmin", color: T3, padding: "1.4vmin 0" }}>
                {alertsFresh?.stale ? "Couldn't reach Steam — no alerts to show." : "No Steam alerts right now."}
              </div>
            )}

            <div className="min-h-0 flex-1 flex flex-col" style={{ gap: "0.7vmin", overflow: "hidden" }}>
              {alerts.map((a) => {
                const act = a.kind !== "news";
                return (
                  <a key={a.id} href={a.url || `https://store.steampowered.com/app/${a.appid}`}
                    target="_blank" rel="noreferrer"
                    className="ax-row flex items-center"
                    style={{ gap: "1vmin", padding: "0.7vmin", borderRadius: "1vmin", textDecoration: "none", color: "inherit",
                             background: act ? "rgba(255,255,255,0.06)" : "transparent" }}>
                    <div className="flex-none" style={{ width: "5.2vmin", height: "2.5vmin", borderRadius: "0.5vmin", ...img(a.capsule, a.appid) }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate" style={{ fontSize: "1.12vmin", lineHeight: 1.25, color: T1 }}>{a.title}</div>
                      <div className="truncate" style={{ fontSize: "0.95vmin", color: T3, marginTop: "0.15vmin" }}>{a.detail}</div>
                    </div>
                    <span className="flex-none" style={{
                      fontSize: "0.85vmin", lineHeight: 1, padding: "0.35vmin 0.7vmin", borderRadius: "999px",
                      background: act ? "#fafafa" : PANEL_HI, color: act ? "#0b0b0d" : T3,
                      border: act ? "none" : `1px solid ${LINE}`, fontWeight: 700, textTransform: "uppercase",
                    }}>{a.kind === "news" ? "news" : a.kind === "update" ? "update" : a.kind === "paused" ? "paused" : "dl"}</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {/* featured hero — real Steam hero art, auto-scrolling */}
        <div className="relative overflow-hidden rounded-[2vmin]" style={{ flex: "1 1 0%", minHeight: "18vmin", border: `1px solid ${LINE}` }}>
          <div key={featured.key} className="absolute inset-0" style={{ ...img(featured.art, featured.name), animation: "axFade .5s ease" }} />
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.92) 6%, rgba(0,0,0,0.35) 55%, rgba(0,0,0,0.15))" }} />
          <div className="absolute inset-x-0 bottom-0 h-2/3" style={{ background: "linear-gradient(to top, rgba(0,0,0,0.92), transparent)" }} />
          <div className="absolute left-[2vmin] top-[1.8vmin] rounded-full font-semibold" style={{ padding: "0.5vmin 1.3vmin", fontSize: "1.1vmin", lineHeight: 1, background: "rgba(255,255,255,0.9)", color: "#0b0b0d" }}>Featured</div>
          <div className="absolute bottom-[2vmin] left-[2.2vmin] max-w-[62%]">
            <div className="text-[3.4vmin] font-bold leading-[1.05]">{featured.name}</div>
            <p className="mt-[0.8vmin] text-[1.25vmin]" style={{ color: T2 }}>
              {featured.detail}
            </p>
            <button type="button" onClick={featured.run}
              className={`${fx(1, 0)} act-b act-main inline-flex items-center rounded-full font-bold`}
              style={{ marginTop: "1.7vmin", padding: "1.05vmin 3.2vmin", fontSize: "1.7vmin", lineHeight: 1, gap: "0.7vmin" }}>
              <span style={{ fontSize: "1.2vmin", lineHeight: 1 }}>▶</span>Play
            </button>
          </div>
          {/* auto-scroll position dots */}
          <div className="absolute bottom-[2vmin] right-[2vmin] flex" style={{ gap: "0.5vmin" }}>
            {!railFocused && spotlight.map((_, i) => (
              <span key={i} style={{ width: i === spotIdx ? "1.6vmin" : "0.5vmin", height: "0.5vmin", borderRadius: "999px", background: i === spotIdx ? "#fafafa" : "rgba(255,255,255,0.3)", transition: "width .3s ease, background .3s ease" }} />
            ))}
          </div>
        </div>

        {/* your library rail */}
        <div className="flex-none">
          <SectionHead title={rail[0]?.favorite ? "Favorites and Library" : "Your Library"} action="See All" onAction={onSeeMore} />
          <div className="overflow-hidden" style={{
            maskImage: "linear-gradient(to right, #000 86%, transparent 99%)",
            WebkitMaskImage: "linear-gradient(to right, #000 86%, transparent 99%)",
          }}>
            <div className="flex transition-transform duration-300 ease-out" style={{ gap: "1.4vmin", transform: `translateX(${shift}vmin)`, paddingTop: "1.3vmin", paddingBottom: "1.3vmin" }}>
              {rail.map((g, i) => {
                const foc = i === col;
                return (
                  <div key={g.key} onClick={g.run} className={`${fx(1, 1, i, "ax-card")} relative flex-none cursor-pointer overflow-hidden rounded-[1.4vmin]`}
                    style={{ width: "19vmin", height: "12.5vmin", ...img(g.art ?? "", g.name), border: `1px solid ${foc ? "rgba(255,255,255,0.55)" : LINE}`, transform: foc ? "translateY(-0.6vmin)" : "none", boxShadow: foc ? "0 1.2vmin 3vmin rgba(0,0,0,0.6)" : "none" }}>
                    <div className="absolute inset-x-0 bottom-0" style={{ padding: "1.1vmin 1.2vmin", background: "linear-gradient(to top, rgba(0,0,0,0.94), transparent)" }}>
                      <div className="truncate font-semibold" style={{ fontSize: "1.3vmin", lineHeight: 1.2 }}>{g.favorite && <span aria-label="Favorite" style={{ color: "#ffd75e" }}>★ </span>}{g.name}</div>
                      <div className="truncate" style={{ fontSize: "1.02vmin", lineHeight: 1.3, marginTop: "0.25vmin", color: T2 }}>{detailOf(g)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

      </div>

      {/* ══ RIGHT ══ */}
      <div className="flex w-[34vmin] flex-none flex-col gap-[1.4vmin]">
        <div className="flex-none">
          <SectionHead title="Community" action="" right={<Tell f={newsFresh} now={now} onRetry={loadNews} busy={busy.news} />} />
          <div className="flex flex-col gap-[0.9vmin]" style={dim(newsFresh)}>
            {(news.length ? news.slice(0, COMMUNITY_N) : []).map((n, ci) => (
              <Panel key={`${n.appid}-${n.date}-${ci}`} className="ax-card flex items-center gap-[1.1vmin]">
                <div className="h-[3.6vmin] w-[5.4vmin] flex-none rounded-[0.7vmin]" style={img(n.capsule, n.game)} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[1.22vmin] font-semibold">{n.title}</div>
                  <div className="truncate text-[1.02vmin]" style={{ color: T3 }}>{n.game} · {n.source} · {ago(n.date)}</div>
                </div>
                <a href={n.url} target="_blank" rel="noreferrer"
                  className={`${fx(2, ci)} flex-none rounded-full font-bold`}
                  style={{ padding: "0.5vmin 1.5vmin", fontSize: "1.02vmin", lineHeight: 1, background: PANEL_HI, border: `1px solid ${LINE}`, color: T1, textDecoration: "none" }}>Read</a>
              </Panel>
            ))}
            {!news.length && (
              <Panel className="flex items-center">
                <span style={{ fontSize: "1.1vmin", color: T3 }}>
                  {newsFresh?.stale ? "Steam didn't answer — nothing cached to show."
                    : newsFresh ? "No announcements for your installed games."
                    : "Loading Steam news…"}
                </span>
              </Panel>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <SectionHead title="Recently Played" action="" />
          <Panel className="min-h-0 flex-1 overflow-hidden">
            <div className="flex flex-col" style={{ gap: "0.6vmin" }}>
              {!recent.length && <div style={{ fontSize: "1.2vmin", color: T2 }}>Games you play will show here.</div>}
              {recent.map((g, i) => (
                <div key={g.key} className="ax-row flex items-center" style={{ gap: "1.1vmin", padding: "0.55vmin", borderRadius: "1vmin", background: i === 0 ? PANEL_HI : "transparent" }}>
                  <div className="flex-none" style={{ width: "2.8vmin", height: "3.5vmin", borderRadius: "0.6vmin", ...img(g.art ?? "", g.name) }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold" style={{ fontSize: "1.2vmin", lineHeight: 1.2 }}>{g.name}</div>
                    <div className="truncate" style={{ fontSize: "1vmin", color: T3, marginTop: "0.2vmin" }}>
                      {ago(g.lastPlayed)} <span style={{ color: "#52525b" }}>·</span> {g.platform}
                    </div>
                  </div>
                  <button type="button" onClick={g.run} title={`Play ${g.name}`}
                    className={`${fx(2, COMMUNITY_N + i)} grid flex-none place-items-center`}
                    style={{ width: "2.6vmin", height: "2.6vmin", borderRadius: "999px", background: i === 0 ? "#fafafa" : PANEL_HI, border: `1px solid ${i === 0 ? "transparent" : LINE}`, color: i === 0 ? "#0b0b0d" : T1, fontSize: "1vmin", lineHeight: 1, paddingLeft: "0.12vmin" }}>▶</button>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {/* ══ FAR RIGHT ══ */}
      <div className="flex w-[28vmin] flex-none flex-col gap-[1.4vmin]">
        <Panel className={`${fx(3, 0, 0, "ax-card")} flex-none cursor-pointer`} onClick={onOpenProfile}>
          <div className="flex items-center" style={{ gap: "1.3vmin" }}>
            <div className="relative flex-none">
              <div style={{
                width: "5.4vmin", height: "5.4vmin", borderRadius: "999px",
                border: "0.22vmin solid rgba(255,255,255,0.22)",
                ...(profile?.avatar ? img(profile.avatar, "player") : { background: fallback("player") }),
              }} />
              <span style={{ position: "absolute", right: "0.1vmin", bottom: "0.1vmin", width: "1.35vmin", height: "1.35vmin", borderRadius: "999px", background: "#fafafa", border: "0.28vmin solid #0b0b0d" }} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold" style={{ fontSize: "1.85vmin", lineHeight: 1.15 }}>{profile?.persona ?? "…"}</div>
              <div className="truncate" style={{ fontSize: "1.05vmin", color: T3, marginTop: "0.3vmin" }}>
                {profile?.accountName ? `@${profile.accountName} · Online` : "reading Steam account…"}
              </div>
            </div>
            <span className="flex-none" style={{ color: T3 }}><Ico d={I_ARROW} s={1.4} /></span>
          </div>
          <div style={{ marginTop: "1.4vmin" }}>
            <div className="flex items-baseline" style={{ justifyContent: "space-between", marginBottom: "0.55vmin" }}>
              <span className="font-semibold" style={{ fontSize: "1.1vmin" }}>{lib.length} games</span>
              <span style={{ fontSize: "0.95vmin", color: T3 }}>{totalGb.toLocaleString()} GB on disk</span>
            </div>
            <div style={{ height: "0.5vmin", borderRadius: "999px", background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
              <div style={{ width: "84%", height: "100%", borderRadius: "999px", background: "#fafafa" }} />
            </div>
          </div>
        </Panel>

        <Panel className="min-h-0 flex-1 overflow-hidden" style={{ maskImage: "linear-gradient(to bottom, #000 90%, transparent 99%)", WebkitMaskImage: "linear-gradient(to bottom, #000 90%, transparent 99%)" }}>
          <div className="flex items-center" style={{ width: "100%", justifyContent: "space-between", marginBottom: "0.9vmin" }}>
            <span style={{ fontSize: "0.95vmin", color: T3, letterSpacing: "0.1em", textTransform: "uppercase" }}>Friends</span>
            {/* presence is the thing that rots fastest — when the list is
                last-known-good, "1 of 19 online" is a claim we can't make. */}
            {friendsFresh?.stale
              ? <Tell f={friendsFresh} now={now} onRetry={onRetryFriends} />
              : <span style={{ fontSize: "0.92vmin", color: T3 }}>{friends.filter((f) => f.state !== "offline").length} of {friends.length} online</span>}
          </div>
          {friendsFresh?.stale && !friends.length && (
            <div style={{ fontSize: "1.05vmin", color: T3, lineHeight: 1.4 }}>Steam didn&apos;t answer and there&apos;s no cached list yet.</div>
          )}
          {/* The list is taller than the panel once you have more than a handful
              of friends, and focus walks it row by row — so it scrolls, and the
              focused row is kept in view. */}
          <div ref={friendListRef} className="ax-scroll flex min-h-0 flex-1 flex-col"
            style={{ gap: "0.9vmin", overflowY: "auto", ...dim(friendsFresh) }}>
            {friends.map((f, fi) => {
              const on = f.state !== "offline";
              return (
              <a key={f.steamId} href={f.profileUrl} target="_blank" rel="noreferrer"
                className={`${fx(3, 1 + fi, 0, "ax-row")} flex cursor-pointer items-center`}
                style={{ gap: "0.9vmin", padding: "0.3vmin", borderRadius: "0.8vmin", opacity: on ? 1 : 0.45, textDecoration: "none", color: "inherit" }}>
                <div className="relative flex-none">
                  <div style={{ width: "2.5vmin", height: "2.5vmin", borderRadius: "999px", ...(f.avatar ? img(f.avatar, f.name) : { background: fallback(f.name) }) }} />
                  <span style={{ position: "absolute", right: "-0.1vmin", bottom: "-0.1vmin", width: "0.85vmin", height: "0.85vmin", borderRadius: "999px", background: on ? "#fafafa" : "#52525b", border: "1.5px solid #0b0b0d" }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate" style={{ fontSize: "1.12vmin", lineHeight: 1.2, color: T1 }}>{f.name}</div>
                  <div className="truncate" style={{ fontSize: "0.95vmin", color: T3, marginTop: "0.1vmin" }}>{f.status}</div>
                </div>
                <span className="flex-none" style={{ color: T3 }}><Ico d={I_MSG} s={1.3} /></span>
              </a>
              );
            })}
          </div>
        </Panel>

        {/* Library — what's installed on this PC, across every console */}
        <Panel className="flex-none">
          <style>{`.lib-hit { display: block; width: calc(100% + 1.2vmin); margin: -0.6vmin; padding: 0.6vmin; border-radius: 1vmin; text-align: left; cursor: pointer; transition: background .15s; }
            .lib-hit:hover, .lib-hit:focus-visible { background: rgba(255,255,255,0.07); outline: none; }
            .lib-chip { border-radius: 999px; padding: 0.15vmin 0.5vmin; margin: -0.15vmin -0.5vmin; cursor: pointer; }
            .lib-chip:hover, .lib-chip:focus-visible { background: rgba(255,255,255,0.1); outline: none; }`}</style>
          <button type="button" className="lib-hit" title="See all games" onClick={() => onBrowse?.("")} style={{ marginBottom: "0.6vmin" }}>
          <div className="flex items-center" style={{ gap: "0.9vmin", marginBottom: "1.4vmin" }}>
            <ClockMark size={2.1} color={T2} />
            <div className="font-semibold" style={{ fontSize: "1.35vmin", lineHeight: 1 }}>Library</div>
            <span style={{ marginLeft: "auto", padding: "0.32vmin 0.95vmin", borderRadius: "999px", fontSize: "0.92vmin", lineHeight: 1, background: PANEL_HI, border: `1px solid ${LINE}`, color: T3 }}>
              {consoles.length === 1 ? consoles[0].name : `${consoles.length} consoles`}
            </span>
          </div>

          <div style={{ marginBottom: "1.2vmin" }}>
            <div className="font-bold" style={{ fontSize: "3.2vmin", lineHeight: 1, letterSpacing: "-0.01em" }}>
              {gb(allGb)}<span style={{ fontSize: "1.5vmin", color: T2, marginLeft: "0.3vmin" }}>GB</span>
            </div>
            <div style={{ fontSize: "1.02vmin", color: T3, marginTop: "0.45vmin" }}>
              {installs.length} games installed{playedWeek ? ` · ${playedWeek} played this week` : ""}
            </div>
          </div>
          </button>

          {/* How the space splits between consoles */}
          <div className="flex overflow-hidden" role="img" aria-label={consoles.map((c) => `${c.name} ${gb(c.gb)} GB`).join(", ")}
            style={{ height: "0.6vmin", gap: "0.2vmin", borderRadius: "999px", background: "rgba(255,255,255,0.1)" }}>
            {consoles.map((c) => <div key={c.name} style={{ flex: `${c.gb} 0 0`, minWidth: "0.4vmin", background: c.color }} />)}
          </div>
          <div className="flex flex-wrap" style={{ gap: "0.5vmin 1.3vmin", marginTop: "0.8vmin", marginBottom: "1.5vmin" }}>
            {consoles.map((c) => (
              <button type="button" key={c.name} className="lib-chip inline-flex items-center" title={`See ${c.name} games`} onClick={() => onBrowse?.(c.name)} style={{ gap: "0.5vmin", fontSize: "0.95vmin", color: T2 }}>
                <span style={{ width: "0.75vmin", height: "0.75vmin", borderRadius: "999px", background: c.color }} />
                {c.name}<span style={{ color: T3 }}>{gb(c.gb)} GB</span>
              </button>
            ))}
          </div>

          <div style={{ fontSize: "0.95vmin", color: T3, marginBottom: "0.9vmin", letterSpacing: "0.1em", textTransform: "uppercase" }}>Largest installs</div>
          <div className="flex flex-col" style={{ gap: "0.4vmin" }}>
            {biggest.map((g) => (
              <button type="button" key={g.key} className="lib-hit flex items-center" title={`Find ${g.name} in All games`} onClick={() => onBrowse?.(g.name)} style={{ display: "flex", gap: "0.9vmin" }}>
                <div className="flex-none" style={{ width: "2vmin", height: "2.5vmin", borderRadius: "0.5vmin", ...img(g.icon, g.name) }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between" style={{ gap: "0.6vmin" }}>
                    <div className="truncate" style={{ fontSize: "1.08vmin" }}>{g.name}</div>
                    <div className="flex-none font-semibold" style={{ fontSize: "1vmin", color: T2 }}>{gb(g.gb)} GB</div>
                  </div>
                  <div style={{ marginTop: "0.45vmin", height: "0.42vmin", borderRadius: "999px", background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                    {/* The game's own picture squeezed into the bar, so it carries that game's colors. */}
                    <div style={{ width: `${Math.max(3, Math.round((g.gb / maxGb) * 100))}%`, height: "100%", borderRadius: "999px",
                      background: `${g.tint ? `url("${g.tint}") center / 100% 100% no-repeat, ` : ""}${CONSOLE_COLOR[g.platform] ?? T2}`, filter: "saturate(1.6) brightness(1.15)" }} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
