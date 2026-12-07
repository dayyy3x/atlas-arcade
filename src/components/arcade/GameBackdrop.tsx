"use client";

// ATLAS ARCADE — the color behind Home and the Store, taken from the game on screen. It's that game's
// own picture, blurred until only the colors are left, so nothing has to be worked out
// and any console's art works. The old one stays underneath while the new one fades in.

import { useEffect, useState } from "react";

const HOLD_MS = 160, FADE_MS = 700;

export default function GameBackdrop({ art }: { art: string }) {
  const [layers, setLayers] = useState<{ id: number; art: string }[]>([]);
  useEffect(() => {
    if (!art) return;
    let live = true, drop = 0;
    // Wait a moment so running along the cards doesn't start a fade for each one, and
    // load the picture first so it never fades in empty.
    const t = window.setTimeout(() => {
      const img = new Image();
      img.onload = () => {
        if (!live) return;
        setLayers((l) => (l[l.length - 1]?.art === art ? l : [...l.slice(-1), { id: (l[l.length - 1]?.id ?? 0) + 1, art }]));
        drop = window.setTimeout(() => setLayers((l) => l.slice(-1)), FADE_MS + 100);
      };
      img.fetchPriority = "high";
      img.src = art;
    }, HOLD_MS);
    return () => { live = false; window.clearTimeout(t); window.clearTimeout(drop); };
  }, [art]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden" style={{ zIndex: -1, background: "#0b0c10" }}>
      <style>{`@keyframes gbIn { from { opacity: 0 } to { opacity: 1 } } .gb { animation: gbIn ${FADE_MS}ms ease both; } @media (prefers-reduced-motion: reduce) { .gb { animation: none; } }`}</style>
      {layers.map((l) => (
        <div key={l.id} className="gb absolute" style={{ inset: "-12vmin", backgroundImage: `url("${l.art}")`, backgroundSize: "cover", backgroundPosition: "center", filter: "blur(7vmin) saturate(1.9) brightness(0.95)" }} />
      ))}
      {/* Dark enough that text stays readable over even a bright game. */}
      <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(8,9,12,0.5), rgba(8,9,12,0.68))" }} />
    </div>
  );
}
