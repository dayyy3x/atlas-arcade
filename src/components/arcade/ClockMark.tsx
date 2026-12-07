"use client";

// Clock dial — the shape came from a Uiverse loader (mrhyddenn), but the hands
// now read the ACTUAL time instead of spinning on arbitrary timers.
//
// Hands are real spans, not ::before/::after: styled-jsx scopes keyframe names
// and strips animation timings on pseudo-elements, which breaks the dial.
//
// The second hand is a CSS rotation given a NEGATIVE animation-delay equal to
// the current seconds. That starts it phase-correct and lets the browser own
// the sweep, so this component re-renders once a minute, not once a second.

import { useEffect, useState } from "react";

export default function ClockMark({
  size = 2.8,
  color = "#a1a1aa",
  seconds = true,
}: { size?: number; color?: string; seconds?: boolean }) {
  const [t, setT] = useState<Date | null>(null);

  useEffect(() => {
    setT(new Date());
    // Land the first tick on the next minute boundary so the hand moves when
    // the real minute does, then hold to the minute after that.
    let interval = 0;
    const timeout = window.setTimeout(() => {
      setT(new Date());
      interval = window.setInterval(() => setT(new Date()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => { window.clearTimeout(timeout); window.clearInterval(interval); };
  }, []);

  const hand = (lengthFrac: number, deg: number, weight: number) => ({
    position: "absolute" as const,
    left: "50%",
    top: `${(size * (0.5 - lengthFrac)).toFixed(3)}vmin`,
    width: 0,
    height: `${(size * lengthFrac).toFixed(3)}vmin`,
    borderLeft: `${weight}px solid ${color}`,
    borderRadius: "1px",
    transformOrigin: "bottom" as const,
    transform: `rotate(${deg}deg)`,
  });

  // Server render has no clock — draw the bare dial rather than flash a wrong
  // time and then correct it.
  const mins = t?.getMinutes() ?? null;
  const hrs = t ? t.getHours() % 12 : null;
  const secs = t ? t.getSeconds() + t.getMilliseconds() / 1000 : 0;

  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        flex: "none",
        width: `${size}vmin`,
        height: `${size}vmin`,
        borderRadius: "50%",
        border: `1px solid ${color}`,
      }}
    >
      {mins !== null && hrs !== null && (
        <>
          {/* hour hand also drifts through the hour, like a real movement */}
          <span style={hand(0.27, hrs * 30 + mins * 0.5, 1.4)} />
          <span style={hand(0.38, mins * 6, 1)} />
          {seconds && (
            <span
              style={{
                ...hand(0.4, 0, 1),
                opacity: 0.4,
                animation: "atlasSweep 60s linear infinite",
                animationDelay: `${-secs}s`,
              }}
            />
          )}
        </>
      )}
      <style jsx global>{`
        @keyframes atlasSweep {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>
    </span>
  );
}
