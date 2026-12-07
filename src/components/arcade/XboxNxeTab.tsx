"use client";

// ATLAS ARCADE — Xbox tab, 360 "New Xbox Experience" skin: the 2008 Metro dash.
// Centred tile grid with one big feature tile, lowercase nav, gold gamerscore,
// green tiles that sheen on hover and lift off a soft floor shadow.
//
// Layout, grid template and tile treatment are ported from WinX360 (MIT,
// github.com/thiagordsfx/WinX360) — its App.css grid areas and .tile rules,
// rewritten for this codebase's inline-style convention. The data underneath is
// the same real account feed the Series X|S skin uses (lib/xboxLocal.ts).

import { useCallback, useEffect, useState } from "react";
import { usePoll, REFRESH } from "@/lib/usePoll";
import { playSfx } from "@/lib/arcadeSfx";

export interface XboxGame {
  id: string;
  name: string;
  publisher: string | null;
  art: string | null;
  hero: string | null;
  pfn: string | null;
  titleId: string | null;
  minutes: number | null;
  owned: boolean;
  installed: boolean;
  achievements: { unlocked: number; total: number; score: number; scoreTotal: number } | null;
}

interface Achievement {
  id: string; name: string; description: string; score: number;
  unlocked: boolean; secret: boolean; rarity: number | null; icon: string | null;
}

const TILE = "#108710";
const GOLD = "#ffcc00";
// WinX360's home grid, in vmin so it scales with the arcade's other screens.
const AREAS = ["c1r1", "center", "c4r1", "c1r2", "c4r2", "c1r3", "c2r3", "c3r3", "c4r3"] as const;

const hours = (m: number | null) => (m == null ? null : m < 60 ? `${m} min` : `${Math.round(m / 60)} hrs`);

export default function XboxNxeTab({
  games, col, focused, busy, err, cacheErr, onFocus, onSelect, deep, ach, onAch, onSetDeep, me, clock,
}: {
  games: XboxGame[];
  col: number;
  focused: boolean;
  busy: boolean;
  err: string | null;
  cacheErr: string | null;
  onFocus: (i: number) => void;
  onSelect: (i: number) => void;
  deep: boolean;
  ach: number;
  onAch: (i: number) => void;
  onSetDeep: (deep: boolean) => void;
  me: { gamertag: string; gamerscore: number; gamerpic: string | null; friends: number; gamePass: boolean } | null;
  clock: string;
}) {
  const sel = games[Math.min(col, games.length - 1)] ?? null;

  // In-place hover highlight: the cell under the cursor lights up where it sits,
  // independent of the NXE center-focus. Hovering doesn't yank the tile to the
  // middle — that's what a click does. While the mouse is over the grid the
  // permanent center-focus ring is suppressed, so nothing "stays highlighted";
  // it comes back when the mouse leaves (that ring is the gamepad's cursor).
  const [hoverIdx, setHoverIdx] = useState(-1);
  const [mouseIn, setMouseIn] = useState(false);

  const [list, setList] = useState<Achievement[]>([]);
  const titleId = sel?.titleId ?? null;
  const loadAch = useCallback(() => {
    if (!titleId) { setList([]); return; }
    fetch(`/api/arcade/xbox?title=${titleId}`, { cache: "no-store" }).then((r) => r.json())
      .then((d) => setList(d?.achievements ?? [])).catch(() => setList([]));
  }, [titleId]);
  useEffect(loadAch, [loadAch]);
  usePoll(loadAch, REFRESH.library);

  // The grid shows nine cells; the rest of the library rotates through them as
  // focus moves, the way the NXE grid pages rather than scrolls.
  // Stable 9-per-page grid (the controller must land on EACH box
  // like the mouse does, not carousel the roster through the center). box i shows
  // pageGames[i]; `col` is the global index of the focused game, so col % 9 is the
  // focused box within the page and Math.floor(col / 9) is the page.
  const XPER = 9;
  const xpage = Math.floor(col / XPER);
  const pageGames = games.slice(xpage * XPER, xpage * XPER + XPER);
  const cells = AREAS.map((_, i) => pageGames[i] ?? null);

  const achCells = [...list]
    .sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.score - a.score)
    .slice(0, 9);

  const today = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  return (
    <div className="absolute inset-0 z-10 overflow-hidden">
      {/* NXE themes were a still image behind a green wash — the focused title's
          art stands in for the theme. */}
      {sel?.hero && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={sel.hero} src={sel.hero} alt="" className="nxe-theme pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ filter: "blur(0.5vmin) saturate(0.9)", transform: "scale(1.06)" }} />
      )}
      <div className="pointer-events-none absolute inset-0" style={{
        background: "radial-gradient(120% 90% at 50% 0%, rgba(24,62,24,0.55) 0%, rgba(8,22,9,0.8) 55%, rgba(4,12,5,0.93) 100%)",
      }} />

      {/* ── header: gamertag, gold gamerscore, clock ── */}
      <div className="absolute flex items-center" style={{ top: "3vmin", right: "4.5vmin", gap: "1.6vmin" }}>
        {me ? (
          <>
            <span className="flex flex-col items-end">
              <span style={{ fontSize: "1.9vmin", fontWeight: 600, textShadow: "0.1vmin 0.1vmin 0.3vmin rgba(0,0,0,0.8)" }}>{me.gamertag}</span>
              <span style={{ fontSize: "1.5vmin", fontWeight: 700, color: GOLD, textShadow: "0.1vmin 0.1vmin 0.3vmin rgba(0,0,0,0.8)" }}>
                {me.gamerscore.toLocaleString()} G
              </span>
            </span>
            {me.gamerpic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.gamerpic} alt={me.gamertag} style={{ width: "4.4vmin", height: "4.4vmin", objectFit: "cover", border: "0.22vmin solid #fff", boxShadow: "0 0 1vmin rgba(0,0,0,0.5)" }} />
            ) : (
              <span style={{ display: "block", width: "4.4vmin", height: "4.4vmin", background: "#ddd", border: "0.22vmin solid #fff" }} />
            )}
          </>
        ) : (
          <span style={{ fontSize: "1.6vmin", opacity: 0.6 }}>not signed in</span>
        )}
        <span className="flex flex-col items-end" style={{ marginLeft: "1vmin", textShadow: "0.1vmin 0.1vmin 0.4vmin rgba(0,0,0,0.8)" }}>
          <span style={{ fontSize: "2.1vmin", fontWeight: 700, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{clock}</span>
          <span style={{ fontSize: "1.15vmin", opacity: 0.8, textTransform: "uppercase", letterSpacing: "0.08em" }}>{today}</span>
        </span>
      </div>

      {/* ── lowercase nav, NXE's signature ── */}
      <div className="absolute flex" style={{ top: "3.4vmin", left: "13vmin", gap: "4.4vmin", fontSize: "2.6vmin", fontWeight: 300, textTransform: "lowercase" }}>
        {([["games", false], ["achievements", true]] as const).map(([label, isDeep]) => (
          // Clickable with the mouse (the games/achievements
          // labels were dead text — only the bumpers switched views). Hover ticks,
          // click confirms + flips the view via onSetDeep (which plays its own sound).
          <span key={label} role="button"
            onMouseEnter={() => { if (deep !== isDeep) playSfx("nav", "xbox"); }}
            onClick={() => { if (deep === isDeep) { playSfx("nav", "xbox"); return; } onSetDeep(isDeep); }}
            style={{
            cursor: "pointer",
            opacity: deep === isDeep ? 1 : 0.45,
            fontWeight: deep === isDeep ? 600 : 300,
            transform: deep === isDeep ? "scale(1.05)" : "none",
            textShadow: "0.1vmin 0.1vmin 0.3vmin rgba(0,0,0,0.8)",
            transition: "opacity 300ms, transform 200ms",
          }}>{label}</span>
        ))}
      </div>

      {/* ── the grid. Keyed on the view so switching games ↔ achievements
             replays WinX360's dashboard entrance instead of hard-cutting. ── */}
      <div key={deep ? "ach" : "games"} className="nxe-enter absolute"
        style={{ top: "9.5vmin", left: "11vmin", right: "3vmin", bottom: "9vmin" }}>
        <div className="grid h-full"
          onMouseEnter={() => setMouseIn(true)}
          onMouseLeave={() => { setMouseIn(false); setHoverIdx(-1); }}
          style={{
          gridTemplateColumns: "22vmin 29vmin 29vmin 22vmin",
          gridTemplateRows: "17vmin 17vmin 17vmin",
          gridTemplateAreas: `"c1r1 center center c4r1" "c1r2 center center c4r2" "c1r3 c2r3 c3r3 c4r3"`,
          gap: "0.35vmin",
          justifyContent: "center", alignContent: "center",
        }}>
          {(deep ? achCells : cells).map((item, i) => {
            const area = AREAS[i];
            const big = area === "center";
            const game = deep ? null : (item as XboxGame | null);
            const a = deep ? (item as Achievement | undefined) : null;
            const on = deep ? i === Math.min(ach, achCells.length - 1) : i === col % XPER;
            const foc = focused && on && !mouseIn;
            if (!game && !a) {
              return <div key={area} style={{ gridArea: area, background: "rgba(255,255,255,0.03)" }} />;
            }
            const lit = foc || hoverIdx === i;
            // Full-bleed only when we have WIDE hero art; a portrait boxart is
            // contained (whole poster, no wrong crop) instead of cover-zoomed.
            const wide = !!game?.hero;
            const imgSrc = (game ? (game.hero ?? game.art) : a?.icon)!;
            return (
              <button key={area + (game?.id ?? a?.id ?? "")} type="button"
                onMouseEnter={() => { playSfx("nav", "xbox"); setHoverIdx(i); }}
                onMouseLeave={() => setHoverIdx((h) => (h === i ? -1 : h))}
                onClick={() => {
                  // Click/confirm sound; then act on the clicked box's own game.
                  playSfx("tab", "xbox");
                  if (deep) { onAch(i); return; }
                  if (game) onSelect(xpage * XPER + i);   // launch the clicked box's game
                }}
                className="relative overflow-hidden"
                style={{
                  gridArea: area,
                  background: a && !a.unlocked ? "#1a1a1a" : TILE,
                  border: lit ? "0.25vmin solid #fff" : "0.25vmin solid transparent",
                  transform: lit ? "scale(1.05)" : "none",
                  boxShadow: lit ? "0 0.8vmin 1.5vmin rgba(0,0,0,0.5)" : "none",
                  zIndex: lit ? 5 : 1,
                  transition: "transform 200ms, box-shadow 200ms",
                  cursor: "pointer",
                }}>
                {/* Portrait boxart is CONTAINED (whole art, no wrong crop); a
                    blurred copy of the same art fills the cell behind it so there's
                    no flat darker frame around it. Wide hero art just covers. */}
                {game && !wide && imgSrc && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgSrc} alt="" aria-hidden className="absolute inset-0 h-full w-full"
                    style={{ objectFit: "cover", transform: "scale(1.12)", filter: "blur(1.4vmin) brightness(0.55) saturate(1.15)" }} />
                )}
                {(game?.hero || game?.art || a?.icon) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgSrc} alt="" className="nxe-art absolute inset-0 h-full w-full"
                    style={{
                      objectFit: game && wide ? "cover" : "contain",
                      padding: a ? "2.4vmin" : 0,
                      filter: a && !a.unlocked ? "grayscale(1) brightness(0.5)" : "none",
                    }} />
                )}
                {/* WinX360's corner sheen */}
                <span className="pointer-events-none absolute inset-0" style={{
                  background: "radial-gradient(circle at 0% 0%, rgba(255,255,255,0.25) 0%, transparent 70%)",
                  opacity: lit ? 1 : 0, transition: "opacity 300ms",
                }} />
                <span className="absolute" style={{
                  left: "1vmin", right: "1vmin", bottom: "0.9vmin", textAlign: "left",
                  fontSize: big ? "1.7vmin" : "1.25vmin", fontWeight: 400, lineHeight: 1.25,
                  textShadow: "0 0.15vmin 0.5vmin rgba(0,0,0,0.9)",
                  background: game ? "linear-gradient(to top, rgba(0,0,0,0.8), transparent)" : "none",
                  paddingTop: "1.4vmin",
                }}>
                  {game ? game.name : a!.secret && !a!.unlocked ? "Secret achievement" : a!.name}
                  {a && <span style={{ display: "block", fontSize: "1.1vmin", color: a.unlocked ? GOLD : "rgba(255,255,255,0.5)" }}>{a.score} G{a.rarity != null ? ` · ${a.rarity.toFixed(1)}%` : ""}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── footer: the focused item's line, plus the A prompt ── */}
      <div className="absolute flex items-end justify-between" style={{ left: "13vmin", right: "4.5vmin", bottom: "3.4vmin" }}>
        <div style={{ maxWidth: "60vmin" }}>
          {sel ? (
            <>
              <div style={{ fontSize: "2.2vmin", fontWeight: 600, textShadow: "0.1vmin 0.1vmin 0.4vmin rgba(0,0,0,0.9)" }}>{sel.name}</div>
              <div style={{ fontSize: "1.4vmin", opacity: 0.78, marginTop: "0.5vmin" }}>
                {[sel.publisher, hours(sel.minutes) && `${hours(sel.minutes)} played`,
                  sel.achievements && `${sel.achievements.score} of ${sel.achievements.scoreTotal} G`,
                  sel.installed ? "installed" : "not installed here"].filter(Boolean).join("  ·  ")}
              </div>
              {err && <div style={{ fontSize: "1.3vmin", color: "#ff9b9b", marginTop: "0.5vmin" }}>launch failed — {err}</div>}
            </>
          ) : (
            <div style={{ fontSize: "1.6vmin", opacity: 0.7 }}>{cacheErr ?? "No Xbox titles in the app's cache yet."}</div>
          )}
        </div>
        <button type="button" onClick={() => onSelect(col)} disabled={deep || !sel}
          className="ax-i flex items-center" style={{
            gap: "0.8vmin", background: "none", border: "none", padding: 0,
            fontSize: "1.5vmin", color: deep ? "rgba(255,255,255,0.4)" : "#fff", cursor: deep ? "default" : "pointer",
          }}>
          <span className="grid place-items-center" style={{
            width: "2.2vmin", height: "2.2vmin", borderRadius: "999px",
            background: "#16c60c", color: "#06210a", fontSize: "1.4vmin", fontWeight: 900, lineHeight: 1,
          }}>A</span>
          {busy ? "Opening…" : deep ? "Achievements" : sel?.installed ? "Play" : "View in Store"}
        </button>
      </div>

      <style jsx>{`
        .nxe-enter { animation: nxeEnter 0.55s cubic-bezier(0.25, 1, 0.5, 1) both; }
        @keyframes nxeEnter {
          from { opacity: 0; transform: scale(0.95) translateY(1.2vmin); }
          to   { opacity: 1; transform: none; }
        }
        /* A tile only remounts when its game changes, so moving the selection
           plays this on the two tiles that swapped and leaves the rest alone.
           It rides the art, not the button — the button's transform is the
           focus scale and an animation would win over it. */
        .nxe-art { animation: nxeArt 0.3s cubic-bezier(0.25, 1, 0.5, 1) both; }
        @keyframes nxeArt {
          from { opacity: 0; transform: scale(1.08); }
          to   { opacity: 1; transform: none; }
        }
        .nxe-theme { animation: nxeTheme 0.7s ease-out both; }
        @keyframes nxeTheme {
          from { opacity: 0; }
          to   { opacity: 0.5; }
        }
      `}</style>
    </div>
  );
}
