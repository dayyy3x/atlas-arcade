"use client";

// ATLAS ARCADE — Switch boot, drawn in code.
//
// The console's own opening: the two Joy-Con rails fly in from the sides and
// click onto each other. Drawn from the logo's own two halves rather than a
// video — they share the logo's viewBox so they register exactly, it stays
// sharp at any resolution, and it costs nothing to load.
//
// Timed to sfx/switch/boot.mp3 — the arcade's own Switch jingle, which runs 0.7s
// of silence and then one snap at 0.72s. So the sound starts the moment the
// overlay opens and the rails are timed to MEET on that snap; the glow rides its
// decay. Fired from HERE rather than from the launcher so they can't drift apart.
//
// Phases are driven by state + CSS transitions, NOT keyframe delays: styled-jsx
// strips animation-delay, which has bitten this codebase before.

import { useEffect, useState } from "react";
import { playSfx } from "@/lib/arcadeSfx";

const BLUE = "#00c3e3";
const RED = "#ff3141";
/** ms into the sequence for each phase: rails in, snap, settle, lock, bloom, out. */
const BEATS = [300, 730, 830, 1250, 1500, 1900] as const;
export const SWITCH_BOOT_MS = 2450;

const LEFT_RAIL = "M1365 5154 c-481 -86 -868 -442 -990 -910 -44 -169 -47 -268 -42 -1579 3 -1204 4 -1232 24 -1325 111 -501 467 -858 973 -976 66 -15 150 -18 691 -21 560 -4 618 -3 633 12 15 15 16 208 16 2396 0 1622 -3 2386 -10 2400 -10 18 -27 19 -613 18 -476 -1 -619 -4 -682 -15z m905 -2400 l0 -2026 -407 5 c-375 4 -415 6 -490 25 -322 83 -561 331 -628 654 -22 101 -22 2589 -1 2688 60 281 255 514 518 619 132 53 193 59 621 60 l387 1 0 -2026z";
const LEFT_STICK = "M1451 4169 c-63 -12 -159 -60 -210 -105 -105 -91 -157 -220 -149 -372 4 -79 9 -100 41 -164 47 -97 118 -168 215 -216 67 -33 84 -37 171 -40 79 -3 107 0 160 18 217 73 348 284 311 500 -43 257 -287 429 -539 379z";
const RIGHT_RAIL = "M3157 5163 c-4 -3 -7 -1087 -7 -2409 0 -2181 1 -2402 16 -2408 27 -10 803 -6 899 4 406 46 764 293 959 660 25 47 58 126 75 175 63 188 61 138 61 1575 0 1147 -2 1318 -16 1391 -99 521 -496 914 -1018 1004 -70 12 -178 15 -526 15 -240 0 -440 -3 -443 -7z m1068 -2178 c156 -41 284 -160 336 -312 33 -94 32 -232 -1 -318 -61 -158 -181 -269 -335 -310 -250 -65 -516 86 -589 334 -22 76 -21 204 4 282 75 245 335 389 585 324z";

/** Both halves are the same drawing with different paths — same box, same transform. */
function Half({ color, paths, style }: { color: string; paths: string[]; style: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 550 550" className="absolute inset-0 h-full w-full" style={style}>
      <g transform="translate(0,550) scale(0.1,-0.1)" style={{ fill: color }}>
        {paths.map((d) => <path key={d.slice(0, 12)} d={d} />)}
      </g>
    </svg>
  );
}

export default function SwitchBootIntro({ open, onDone }: { open: boolean; onDone: () => void }) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!open) { setPhase(0); return; }
    playSfx("boot", "switch");
    const timers = BEATS.map((at, i) => window.setTimeout(() => setPhase(i + 1), at));
    timers.push(window.setTimeout(onDone, SWITCH_BOOT_MS));
    return () => timers.forEach(window.clearTimeout);
  }, [open, onDone]);

  if (!open) return null;

  const railsIn = phase >= 1;
  const clicked = phase >= 2;
  const settled = phase >= 3;
  const locked = phase >= 4;
  const bloom = phase >= 5;
  const out = phase >= 6;

  // The rails travel fast and stop dead — a Joy-Con rail doesn't ease out, it
  // hits the end of the slot. 420ms from the first beat puts the stop on the snap.
  const travel = "transform 420ms cubic-bezier(0.32,0.9,0.2,1)";

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" style={{
      background: "#000",
      opacity: out ? 0 : 1,
      transition: "opacity 550ms ease-in",
    }}>
      {/* the glow the locked mark throws — off until the rails are home */}
      <div className="pointer-events-none absolute left-1/2 top-1/2" style={{
        width: "110vmin", height: "110vmin", marginLeft: "-55vmin", marginTop: "-55vmin",
        background: "radial-gradient(circle, rgba(255,255,255,0.20) 0%, rgba(255,90,110,0.10) 34%, transparent 66%)",
        opacity: bloom ? 1 : locked ? 0.55 : 0,
        transform: locked ? "scale(1)" : "scale(0.7)",
        transition: "opacity 700ms ease-out, transform 1200ms cubic-bezier(0.16,1,0.3,1)",
      }} />

      <div className="absolute left-1/2 top-1/2" style={{
        width: "34vmin", height: "34vmin", marginLeft: "-17vmin", marginTop: "-17vmin",
        // The whole mark takes the recoil of the click, then settles. It brightens
        // on the lock beat rather than washing to white — white reads as a logo
        // fading out, and these are meant to stay Joy-Cons.
        transform: clicked && !settled ? "scale(1.05,0.95)" : "scale(1)",
        filter: locked ? "brightness(1.18) saturate(1.1)" : "none",
        transition: "transform 140ms cubic-bezier(0.34,1.4,0.5,1), filter 420ms ease-out",
      }}>
        <Half color={BLUE} paths={[LEFT_RAIL, LEFT_STICK]} style={{
          transform: railsIn ? "translateX(0)" : "translateX(-62vw)",
          transition: travel,
        }} />
        <Half color={RED} paths={[RIGHT_RAIL]} style={{
          transform: railsIn ? "translateX(0)" : "translateX(62vw)",
          transition: travel,
        }} />
      </div>
    </div>
  );
}
