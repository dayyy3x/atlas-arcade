"use client";

// ATLAS ARCADE — power-off sequence.
//
// The console's own shutdown animation, over a real action: Remote Play is
// actually quit. What the sequence must NOT do is imply the PS5 powered down —
// Sony exposes no remote power-off (every endpoint returns 403, and the console
// doesn't answer LAN discovery either), so the last line reports what genuinely
// happened rather than what the animation looks like it did.

import { useEffect, useState } from "react";

export interface PowerResult {
  quit: boolean;
  wasRunning: boolean;
  error?: string | null;
}

export default function PowerSequence({
  open, result, onDone,
}: {
  open: boolean;
  result: PowerResult | null;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!open) { setPhase(0); return; }
    const t1 = window.setTimeout(() => setPhase(1), 60);
    const t2 = window.setTimeout(() => setPhase(2), 1500);
    const t3 = window.setTimeout(onDone, 5200);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); window.clearTimeout(t3); };
  }, [open, onDone]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center"
      style={{ background: "#03060c", opacity: phase ? 1 : 0, transition: "opacity 420ms ease" }}>
      <div className="flex flex-col items-center" style={{ gap: "3vmin" }}>
        {/* the ring collapses inward, then the readout lands */}
        <div className="relative grid place-items-center" style={{ width: "16vmin", height: "16vmin" }}>
          <span className="absolute" style={{
            inset: 0, borderRadius: "999px",
            border: "0.3vmin solid rgba(122,167,255,0.5)",
            transform: phase >= 1 ? "scale(0.55)" : "scale(1)",
            opacity: phase >= 2 ? 0 : 1,
            transition: "transform 1.4s cubic-bezier(.6,0,.2,1), opacity 700ms ease",
          }} />
          <span className="absolute" style={{
            inset: "3vmin", borderRadius: "999px",
            background: "radial-gradient(circle, rgba(122,167,255,0.45), transparent 68%)",
            transform: phase >= 1 ? "scale(0.2)" : "scale(1)",
            opacity: phase >= 2 ? 0 : 1,
            transition: "transform 1.5s cubic-bezier(.6,0,.2,1), opacity 800ms ease",
          }} />
          <svg viewBox="0 0 24 24" style={{ width: "5vmin", height: "5vmin", opacity: phase >= 2 ? 0.25 : 0.9, transition: "opacity 700ms ease" }}>
            <path d="M12 3.5v8" fill="none" stroke="#cfe0ff" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M7.3 6.6a7.2 7.2 0 1 0 9.4 0" fill="none" stroke="#cfe0ff" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>

        <div className="text-center" style={{ opacity: phase >= 2 ? 1 : 0, transition: "opacity 600ms ease", maxWidth: "70vmin" }}>
          <div style={{ fontSize: "2.2vmin", fontWeight: 600, letterSpacing: "0.01em" }}>
            {result?.error
              ? "Couldn't close Remote Play"
              : result?.wasRunning ? "Remote Play closed" : "Remote Play wasn't running"}
          </div>
          <div style={{ fontSize: "1.4vmin", color: "rgba(255,255,255,0.5)", marginTop: "1vmin", lineHeight: 1.6 }}>
            {result?.error
              ? result.error
              : "Your PS5 is untouched — Sony exposes no remote power-off, so nothing here can shut the console down."}
          </div>
        </div>
      </div>
    </div>
  );
}
