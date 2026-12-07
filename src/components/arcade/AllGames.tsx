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
  run: () => void;
}

export interface AllGamesApi {
  move: (dx: number, dy: number) => void;
  select: () => void;
  /** true = something on top was closed, stay here. */
  back: () => boolean;
}

const COLS = 6;
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ™®©]/g, "").toLowerCase();

export default function AllGames({
  apiRef, games, onClose,
}: {
  apiRef: RefObject<AllGamesApi | null>;
  games: AnyGame[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [zone, setZone] = useState<"bar" | "grid">("grid");
  const [bar, setBar] = useState(0);
  const [at, setAt] = useState(0);
  const search = useRef<HTMLInputElement | null>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);

  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return games.filter((g) => {
      const hay = fold(`${g.name} ${g.platform}`);
      return words.every((w) => hay.includes(w));
    });
  }, [games, query]);
  const i = Math.min(at, Math.max(0, shown.length - 1));

  const tools = [
    { id: "close", label: "Close", on: false, run: onClose },
  ];

  useEffect(() => {
    apiRef.current = {
      move: (dx, dy) => {
        if (zone === "bar") {
          if (dy > 0) setZone("grid");
          else if (dy < 0) search.current?.focus();
          else {
            setBar(Math.max(0, Math.min(tools.length - 1, bar + dx)));
          }
          return;
        }
        if (dy < 0 && i < COLS) { setZone("bar"); return; }
        const n = Math.max(0, Math.min(shown.length - 1, i + dx + dy * COLS));
        setAt(n); cards.current[n]?.scrollIntoView({ block: "nearest" });
      },
      select: () => {
        if (zone === "bar") tools[Math.min(bar, tools.length - 1)]?.run(); else shown[i]?.run();
      },
      back: () => {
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
      </div>
      <div className="flex flex-none flex-wrap" style={{ gap: "1vmin", margin: "2vmin 0" }}>
        {tools.map((t, n) => (
          <button key={t.id} type="button" aria-pressed={t.on || undefined} onClick={() => { setBar(n); t.run(); }} style={chip(zone === "bar" && n === Math.min(bar, tools.length - 1), t.on)}>{t.label}</button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto" style={{ minHeight: 0, padding: "0.6vmin 0.6vmin 4vmin" }}>
        {!shown.length && (
          <div style={{ fontSize: "1.9vmin", color: "#b4b4bd", padding: "4vmin 0" }}>
            {query.trim() ? `Nothing matches "${query.trim()}". Try a shorter name.` : "No games found yet."}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gap: "1.8vmin" }}>
          {shown.map((g, n) => {
            const on = zone === "grid" && n === i;
            return (
              <div key={g.key} ref={(el) => { cards.current[n] = el; }} className="relative"
              >
                <button type="button" onClick={() => { setAt(n); setZone("grid"); g.run(); }} className="block w-full text-left"
                  aria-label={[g.name, g.platform, g.note].filter(Boolean).join(", ")}
                  style={{ borderRadius: "1.2vmin", overflow: "hidden", cursor: "pointer", background: "#181a21", border: `2px solid ${on ? "#fff" : "transparent"}` }}>
                  <span className="relative block" style={{ aspectRatio: "4 / 3", background: "#262a34" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {g.art && <img src={g.art} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover"
                      onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                  </span>
                  <span className="block" style={{ padding: "1vmin 1.2vmin 1.2vmin" }}>
                    <span className="block truncate" style={{ fontSize: "1.6vmin", fontWeight: 600 }}>{g.name}</span>
                    <span className="block truncate" style={{ marginTop: "0.3vmin", fontSize: "1.35vmin", color: "#b4b4bd" }}>
                      {[g.platform, g.note].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
