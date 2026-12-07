"use client";

// ATLAS ARCADE — PlayStation boot, drawn in code.
//
// The Xbox tab's intro is the 360's actual clip (MIT, bundled by WinX360). This
// is the PlayStation opening beat rebuilt in code instead — black, a bloom, the
// mark resolving out of it, one light sweep, out. No video file, so it costs
// nothing to load and stays sharp at any resolution.
//
// Phases are driven by state + CSS transitions, NOT keyframe delays: styled-jsx
// strips animation-delay, which has bitten this codebase before.

import { useEffect, useState } from "react";

const LOGO = "/arcade/logos/playstation.svg";
/** ms into the sequence for each phase, and the total before it closes. */
const BEATS = [260, 1500, 2500, 3350] as const;
export const PS_BOOT_MS = 4050;

export default function PsBootIntro({ open, onDone }: { open: boolean; onDone: () => void }) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!open) { setPhase(0); return; }
    const timers = BEATS.map((at, i) => window.setTimeout(() => setPhase(i + 1), at));
    timers.push(window.setTimeout(onDone, PS_BOOT_MS));
    return () => timers.forEach(window.clearTimeout);
  }, [open, onDone]);

  if (!open) return null;

  const lit = phase >= 1;
  const sweep = phase >= 2;
  const out = phase >= 4;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" style={{
      background: "#000",
      opacity: out ? 0 : 1,
      transition: "opacity 700ms ease-in",
    }}>
      {/* the bloom the mark resolves out of */}
      <div className="pointer-events-none absolute left-1/2 top-1/2" style={{
        width: "120vmin", height: "120vmin", marginLeft: "-60vmin", marginTop: "-60vmin",
        background: "radial-gradient(circle, rgba(160,205,255,0.30) 0%, rgba(70,130,220,0.14) 32%, transparent 68%)",
        opacity: lit ? (phase >= 3 ? 0.75 : 1) : 0,
        transform: lit ? "scale(1)" : "scale(0.55)",
        transition: "opacity 1100ms ease-out, transform 1600ms cubic-bezier(0.16,1,0.3,1)",
      }} />

      {/* PS5's ambient floor glow, low and cool */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{
        height: "42vmin",
        background: "radial-gradient(70% 100% at 50% 130%, rgba(90,150,255,0.30), transparent 70%)",
        opacity: lit ? 1 : 0,
        transition: "opacity 1400ms ease-out",
      }} />

      <div className="absolute left-1/2 top-1/2" style={{
        width: "44vmin", height: "34vmin", marginLeft: "-22vmin", marginTop: "-17vmin",
        opacity: lit ? 1 : 0,
        transform: lit ? "scale(1)" : "scale(0.93)",
        transition: "opacity 1000ms ease-out, transform 1500ms cubic-bezier(0.16,1,0.3,1)",
      }}>
        {/* soft double of the mark, behind — the bloom coming off the glyph */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="" className="absolute inset-0 h-full w-full object-contain"
          style={{ filter: "blur(1.6vmin)", opacity: phase >= 3 ? 0.5 : 0.8, transition: "opacity 900ms ease-out" }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="PlayStation" className="absolute inset-0 h-full w-full object-contain" />

        {/* one light sweep across the mark — masked to the glyph so it reads as
            the logo catching the light, not a bar crossing the screen */}
        <div className="pointer-events-none absolute inset-0" style={{
          maskImage: `url(${LOGO})`, WebkitMaskImage: `url(${LOGO})`,
          maskSize: "contain", WebkitMaskSize: "contain",
          maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat",
          maskPosition: "center", WebkitMaskPosition: "center",
        }}>
          <div className="absolute inset-y-0" style={{
            width: "45%",
            background: "linear-gradient(100deg, transparent, rgba(255,255,255,0.95) 50%, transparent)",
            transform: sweep ? "translateX(230%)" : "translateX(-140%)",
            transition: "transform 1000ms cubic-bezier(0.4,0,0.2,1)",
          }} />
        </div>
      </div>
    </div>
  );
}
