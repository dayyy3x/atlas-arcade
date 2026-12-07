"use client";

// ATLAS ARCADE — PlayStation 3 section: one tall list of PS3, PS2 and PS1 games
// with the focused one enlarged. It owns the keyboard and pad for up, down and
// confirm on this tab (the launcher leaves those alone here); back stays with the launcher.

import { useCallback, useEffect, useRef, useState } from "react";
import { playSfx } from "@/lib/arcadeSfx";

export interface Ps3Game { id: string; name: string; art: string | null; appid?: string; ps1Id?: string; ps2Id?: string; needsBios?: boolean }

const system = (g: Ps3Game) => (g.appid ? "Steam" : g.ps1Id ? "PS1" : g.ps2Id ? "PS2" : "PS3");
const HOLD_DELAY = 340, HOLD_RATE = 110;

export default function Ps3XmbTab({ games, clock, onSelect, blocked = false }: {
  /** Something is open over this tab, so it must ignore the pad and keys. */
  blocked?: boolean;
  games: Ps3Game[];
  col: number;
  focused: boolean;
  clock: string;
  onFocus: (i: number) => void;
  onSelect: (i: number) => void;
}) {
  const [at, setAt] = useState(0);
  const i = Math.min(at, Math.max(0, games.length - 1));
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  const move = useCallback((d: number) => {
    const n = Math.max(0, Math.min(games.length - 1, i + d));
    if (n === i) return;
    setAt(n); playSfx("nav", "ps");
    rows.current[n]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [games.length, i]);
  const choose = useCallback((n: number) => {
    const g = games[n]; if (!g) return;
    setAt(n);
    if (g.needsBios) { playSfx("blocked", "ps"); return; }
    playSfx("select", "ps"); onSelect(n);
  }, [games, onSelect]);

  // The loops below are mounted once and read the latest handlers from here.
  const live = useRef({ move, choose, i, blocked });
  useEffect(() => { live.current = { move, choose, i, blocked }; });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const l = live.current;
      if (l.blocked) return;
      if (e.key === "ArrowUp") { e.preventDefault(); l.move(-1); }
      else if (e.key === "ArrowDown") { e.preventDefault(); l.move(1); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); l.choose(l.i); }
    };
    window.addEventListener("keydown", onKey);

    let raf = 0, primed = false, next = 0, dir = 0, wasA = false;
    const loop = (t: number) => {
      const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
      if (pad) {
        const l = live.current;
        const y = pad.axes[1] ?? 0, a = !!pad.buttons[0]?.pressed;
        const d = pad.buttons[12]?.pressed || y < -0.55 ? -1 : pad.buttons[13]?.pressed || y > 0.55 ? 1 : 0;
        // The press that opened this tab is usually still held: don't act on it.
        if (primed && !l.blocked) {
          if (d && d !== dir) { l.move(d); next = t + HOLD_DELAY; }
          else if (d && t >= next) { l.move(d); next = t + HOLD_RATE; }
          if (a && !wasA) l.choose(l.i);
        }
        primed = true; dir = d; wasA = a;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { window.removeEventListener("keydown", onKey); cancelAnimationFrame(raf); };
  }, []);

  return (
    <div data-native-scroll className="absolute bottom-0 right-0 top-0 z-10 flex flex-col" style={{ left: "var(--rail)", background: "#14181f" }}>
      <div className="flex items-baseline justify-between" style={{ padding: "4vmin 5vmin 2vmin" }}>
        <span style={{ fontSize: "3.4vmin", fontWeight: 700 }}>PlayStation classics</span>
        <span style={{ fontSize: "2vmin", color: "#b7c0cc" }}>{clock}</span>
      </div>
      <div className="flex-1 overflow-y-auto" style={{ padding: "0 5vmin 5vmin", minHeight: 0 }}>
        {!games.length && <div style={{ fontSize: "1.9vmin", color: "#b7c0cc" }}>No games found yet. Add your own disc dumps to the PS3, PS2 or PS1 games folder.</div>}
        {games.map((g, n) => {
          const on = n === i;
          return (
            <button key={g.id} ref={(el) => { rows.current[n] = el; }} type="button" onClick={() => choose(n)}
              aria-label={g.needsBios ? `${g.name}, needs a BIOS` : g.name}
              className="flex w-full items-center text-left transition-all duration-150"
              style={{
                gap: "2.4vmin", padding: on ? "1.8vmin 2vmin" : "1vmin 2vmin", borderRadius: "1.2vmin", cursor: "pointer", color: "#fff",
                background: on ? "#26303d" : "transparent", border: `1px solid ${on ? "#9db4d0" : "transparent"}`, opacity: g.needsBios ? 0.65 : 1,
              }}>
              <span className="flex-none overflow-hidden" style={{ width: on ? "16vmin" : "9vmin", height: on ? "9vmin" : "5vmin", borderRadius: "0.8vmin", background: "#34404f" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {g.art && <img src={g.art} alt="" loading="lazy" className="h-full w-full object-cover" />}
              </span>
              <span className="flex-1" style={{ minWidth: 0, fontSize: on ? "2.8vmin" : "2vmin", fontWeight: on ? 700 : 500 }}>
                {g.name}
                {g.needsBios && <span className="block" style={{ fontSize: "1.6vmin", fontWeight: 400, color: "#f3c98b" }}>Needs a BIOS from your own console</span>}
              </span>
              <span className="flex-none" style={{ fontSize: "1.7vmin", color: "#b7c0cc" }}>{system(g)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
