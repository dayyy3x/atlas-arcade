"use client";

// ATLAS ARCADE — every game from every console in one searchable grid.
// The launcher owns the pad and keyboard and drives this through `apiRef`; the
// search box is the one thing that takes typing itself.

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

export interface AnyGame {
  /** Platform and id, e.g. "steam:620". Unique across every console. */
  key: string;
  name: string;
  platform: string;
  art: string | null;
  /** What choosing it does, when that isn't simply starting the game. */
  note: string | null;
  /** Why it can't start right now, if it can't. */
  blocked: string | null;
  /** "store" = not on this PC, choosing it opens its Store page. */
  kind: "game" | "store";
  favorite: boolean;
  hidden: boolean;
  /** Unix seconds, 0 = never. */
  lastPlayed: number;
  lastError: string | null;
  /** The name before it was changed, if it was. */
  originalName: string | null;
  run: () => void;
}

export interface AllGamesApi {
  move: (dx: number, dy: number) => void;
  select: () => void;
  menu: () => void;
  /** true = something on top was closed, stay here. */
  back: () => boolean;
}

const COLS = 6;
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ™®©]/g, "").toLowerCase();
const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });

type Filter = "all" | "favorites" | "ready" | "blocked" | "hidden";
const FILTERS: { id: Filter; label: string; empty: string }[] = [
  { id: "all", label: "All", empty: "No games found yet." },
  { id: "favorites", label: "Favorites", empty: "No favorites yet. Open a game's menu to add one." },
  { id: "ready", label: "Ready to play", empty: "No games are ready to play." },
  { id: "blocked", label: "Can't start", empty: "Nothing is blocked." },
  { id: "hidden", label: "Hidden", empty: "No hidden games." },
];

export default function AllGames({
  apiRef, games, onClose,
  onFavorite,
  onHide,
  onClearHistory,
  onRescan, scanning, problems,
  onRename,
  startQuery = "",
}: {
  apiRef: RefObject<AllGamesApi | null>;
  games: AnyGame[];
  onClose: () => void;
  onFavorite: (g: AnyGame, on: boolean) => void;
  onHide: (g: AnyGame, on: boolean) => void;
  onClearHistory: () => void;
  onRescan: () => void;
  scanning: boolean;
  /** Folders or services the last scan couldn't read. */
  problems: string[];
  /** An empty name puts the original back. */
  onRename: (g: AnyGame, name: string) => void;
  /** Opens already searched for this, e.g. a console or a game from Home. */
  startQuery?: string;
}) {
  const [query, setQuery] = useState(startQuery);
  const [zone, setZone] = useState<"bar" | "grid">("grid");
  const [bar, setBar] = useState(0);
  const [at, setAt] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState(0);
  const [sureClear, setSureClear] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const search = useRef<HTMLInputElement | null>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);

  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return games.filter((g) => {
      if (g.hidden !== (filter === "hidden")) return false;
      if (filter === "favorites" && !g.favorite) return false;
      if (filter === "ready" && (g.blocked || g.kind === "store")) return false;
      if (filter === "blocked" && !g.blocked) return false;
      const hay = fold(`${g.name} ${g.platform}`);
      return words.every((w) => hay.includes(w));
    });
  }, [games, query, filter]);
  const i = Math.min(at, Math.max(0, shown.length - 1));
  const menuGame = menuKey ? games.find((g) => g.key === menuKey) ?? null : null;
  const openMenu = (g: AnyGame | undefined) => { if (g) { setMenuKey(g.key); setMenuAt(0); } };
  const closeMenu = () => { setMenuKey(null); setRenaming(null); };

  const tools = [
    ...FILTERS.map((f) => ({ id: f.id as string, label: f.label, on: filter === f.id, run: () => { setFilter(f.id); setAt(0); } })),
    { id: "rescan", label: scanning ? "Scanning…" : "Rescan", on: false, run: () => { if (!scanning) onRescan(); } },
    { id: "clear", label: sureClear ? "Press again to clear history" : "Clear play history", on: false, run: () => { if (sureClear) onClearHistory(); setSureClear(!sureClear); } },
    { id: "close", label: "Close", on: false, run: onClose },
  ];
  const choices = menuGame ? [
    { id: "play", label: menuGame.note ?? "Play", run: () => { closeMenu(); menuGame.run(); } },
    { id: "fav", label: menuGame.favorite ? "Remove from favorites" : "Add to favorites", run: () => { onFavorite(menuGame, !menuGame.favorite); closeMenu(); } },
    { id: "rename", label: "Change name", run: () => setRenaming(menuGame.name) },
    ...(menuGame.originalName ? [{ id: "reset", label: `Use original name: ${menuGame.originalName}`, run: () => { onRename(menuGame, ""); closeMenu(); } }] : []),
    { id: "hide", label: menuGame.hidden ? "Show this game again" : "Hide this game", run: () => { onHide(menuGame, !menuGame.hidden); closeMenu(); } },
    { id: "cancel", label: "Cancel", run: closeMenu },
  ] : [];

  useEffect(() => {
    apiRef.current = {
      move: (dx, dy) => {
        if (menuGame) { setMenuAt(Math.max(0, Math.min(choices.length - 1, menuAt + dy))); return; }
        if (zone === "bar") {
          if (dy > 0) setZone("grid");
          else if (dy < 0) search.current?.focus();
          else {
            setBar(Math.max(0, Math.min(tools.length - 1, bar + dx)));
            setSureClear(false);
          }
          return;
        }
        if (dy < 0 && i < COLS) { setZone("bar"); return; }
        const n = Math.max(0, Math.min(shown.length - 1, i + dx + dy * COLS));
        setAt(n); cards.current[n]?.scrollIntoView({ block: "nearest" });
      },
      select: () => {
        if (menuGame) { choices[menuAt]?.run(); return; }
        if (zone === "bar") tools[Math.min(bar, tools.length - 1)]?.run(); else shown[i]?.run();
      },
      menu: () => { if (menuGame) closeMenu(); else if (zone === "grid") openMenu(shown[i]); },
      back: () => {
        if (menuGame) { closeMenu(); return true; }
        return false;
      },
    };
    return () => { apiRef.current = null; };
  });
  // Ready to type straight away with a keyboard; a controller just moves off it.
  useEffect(() => { search.current?.focus(); }, []);

  const leaveSearch = () => { search.current?.blur(); setZone("grid"); setAt(0); };
  const chip = (focused: boolean, on: boolean) => ({
    padding: "1vmin 2vmin", borderRadius: "999px", fontSize: "1.5vmin", fontWeight: 600, cursor: "pointer",
    background: on ? "#fafafa" : "rgba(255,255,255,0.08)", color: on ? "#0a0a0b" : "#fafafa",
    border: `2px solid ${focused ? "#9cd0ff" : "transparent"}`,
  } as const);

  return (
    <div role="dialog" aria-modal="true" aria-label="All games" data-native-scroll className="fixed inset-0 z-40 flex flex-col"
      style={{ background: "#0b0c10", color: "#f4f4f5", padding: "4vmin 5vmin 0" }}>
      <div className="flex flex-none flex-wrap items-center" style={{ gap: "1.6vmin 2.4vmin" }}>
        <div style={{ fontSize: "3.4vmin", fontWeight: 700 }}>All games</div>
        <input ref={search} type="search" value={query} aria-label="Search all games" placeholder={`Search ${games.length} games`} spellCheck={false}
          onChange={(e) => { setQuery(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); leaveSearch(); }
            else if (e.key === "Enter") { e.preventDefault(); leaveSearch(); if (query.trim()) shown[0]?.run(); }
            else if (e.key === "Escape") { e.preventDefault(); if (query) setQuery(""); else onClose(); }
          }}
          style={{ width: "46vmin", padding: "1.1vmin 1.8vmin", borderRadius: "999px", fontSize: "1.8vmin", color: "#fff", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.3)" }} />
        <span role="status" style={{ fontSize: "1.6vmin", color: "#b4b4bd" }}>{shown.length} {shown.length === 1 ? "game" : "games"}</span>
        <span className="ml-auto" style={{ fontSize: "1.5vmin", color: "#b4b4bd" }}>Ⓨ or M for options</span>
      </div>
      <div className="flex flex-none flex-wrap" style={{ gap: "1vmin", margin: "2vmin 0" }}>
        {tools.map((t, n) => (
          <button key={t.id} type="button" aria-pressed={t.on || undefined} onClick={() => { setBar(n); t.run(); }} style={chip(zone === "bar" && n === Math.min(bar, tools.length - 1), t.on)}>{t.label}</button>
        ))}
      </div>
      {problems.length > 0 && (
        <div role="alert" className="flex-none" style={{ marginBottom: "1.4vmin", fontSize: "1.6vmin", color: "#fbbf24" }}>{problems.join(" ")}</div>
      )}

      <div className="flex-1 overflow-y-auto" style={{ minHeight: 0, padding: "0.6vmin 0.6vmin 4vmin" }}>
        {!shown.length && (
          <div style={{ fontSize: "1.9vmin", color: "#b4b4bd", padding: "4vmin 0" }}>
            {query.trim() ? `Nothing matches "${query.trim()}"${filter === "all" ? ". Try a shorter name." : " here. Try All, or a shorter name."}` : FILTERS.find((f) => f.id === filter)?.empty}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gap: "1.8vmin" }}>
          {shown.map((g, n) => {
            const on = zone === "grid" && n === i;
            const line = g.lastError ? "Didn't start last time" : g.lastPlayed ? `Played ${day(g.lastPlayed)}` : null;
            return (
              <div key={g.key} ref={(el) => { cards.current[n] = el; }} className="relative"
                onContextMenu={(e) => { e.preventDefault(); setAt(n); setZone("grid"); openMenu(g); }}
              >
                <button type="button" onClick={() => { setAt(n); setZone("grid"); g.run(); }} className="block w-full text-left"
                  aria-label={[g.name, g.platform, g.blocked ? `can't start: ${g.blocked}` : g.note].filter(Boolean).join(", ")}
                  style={{ borderRadius: "1.2vmin", overflow: "hidden", cursor: "pointer", background: "#181a21", border: `2px solid ${on ? "#fff" : "transparent"}` }}>
                  <span className="relative block" style={{ aspectRatio: "4 / 3", background: "#262a34" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {g.art && <img src={g.art} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover"
                      style={{ opacity: g.blocked ? 0.45 : 1 }}
                      onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                  </span>
                  <span className="block" style={{ padding: "1vmin 1.2vmin 1.2vmin" }}>
                    <span className="block truncate" style={{ fontSize: "1.6vmin", fontWeight: 600 }}>{g.name}</span>
                    <span className="block truncate" style={{ marginTop: "0.3vmin", fontSize: "1.35vmin", color: "#b4b4bd" }}>
                      {[g.platform, g.blocked ? null : line, g.blocked ? null : g.note].filter(Boolean).join(" · ")}
                    </span>
                    {g.blocked && <span className="block" style={{ marginTop: "0.3vmin", fontSize: "1.35vmin", color: "#fbbf24" }}>{g.blocked}</span>}
                  </span>
                </button>
                {g.favorite && <span aria-label="Favorite" className="absolute" style={{ left: "1vmin", top: "0.8vmin", fontSize: "2vmin", color: "#ffd75e", textShadow: "0 0 0.8vmin #000" }}>★</span>}
                <button type="button" aria-label={`Options for ${g.name}`} onClick={() => { setAt(n); setZone("grid"); openMenu(g); }} className="absolute grid place-items-center"
                  style={{ right: "0.8vmin", top: "0.8vmin", width: "3.4vmin", height: "3.4vmin", borderRadius: "999px", background: "rgba(0,0,0,0.65)", color: "#fff", fontSize: "2vmin", lineHeight: 1, cursor: "pointer" }}>⋯</button>
              </div>
            );
          })}
        </div>
      </div>

      {menuGame && (
        <div className="absolute inset-0 grid place-items-center" style={{ background: "rgba(0,0,0,0.7)" }} onClick={closeMenu}>
          <div role="dialog" aria-modal="true" aria-label={`Options for ${menuGame.name}`} onClick={(e) => e.stopPropagation()}
            style={{ width: "54vmin", padding: "2.6vmin", borderRadius: "1.6vmin", background: "#1b1e27" }}>
            <div style={{ fontSize: "2.4vmin", fontWeight: 700 }}>{menuGame.name}</div>
            <div style={{ margin: "0.4vmin 0 1.8vmin", fontSize: "1.5vmin", color: "#b4b4bd" }}>{menuGame.platform}</div>
            {menuGame.lastError && <div style={{ marginBottom: "1.6vmin", fontSize: "1.5vmin", color: "#fbbf24" }}>Last time: {menuGame.lastError}</div>}
            {renaming !== null && (
              <form className="flex" style={{ gap: "1vmin", marginBottom: "1.6vmin" }} onSubmit={(e) => { e.preventDefault(); const n = renaming.trim(); if (n) { onRename(menuGame, n); closeMenu(); } }}>
                <input autoFocus aria-label="New name" value={renaming} maxLength={100} onChange={(e) => setRenaming(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setRenaming(null); } }}
                  style={{ flex: 1, minWidth: 0, padding: "1.1vmin 1.4vmin", borderRadius: "0.8vmin", fontSize: "1.7vmin", color: "#fff", background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.35)" }} />
                <button type="submit" disabled={!renaming.trim()} style={{ padding: "1.1vmin 2vmin", borderRadius: "0.8vmin", fontSize: "1.6vmin", fontWeight: 700, background: "#fafafa", color: "#0a0a0b", cursor: "pointer" }}>Save</button>
              </form>
            )}
            {choices.map((c, n) => (
              <button key={c.id} type="button" onClick={c.run} onMouseEnter={() => setMenuAt(n)} className="block w-full text-left"
                style={{ padding: "1.2vmin 1.6vmin", borderRadius: "0.9vmin", fontSize: "1.8vmin", cursor: "pointer", background: n === menuAt ? "#fafafa" : "transparent", color: n === menuAt ? "#0a0a0b" : "#f4f4f5" }}>{c.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
