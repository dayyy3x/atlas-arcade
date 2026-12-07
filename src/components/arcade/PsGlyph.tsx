"use client";

// ATLAS ARCADE — DualSense face buttons, drawn.
//
// The tab was labelling things Ⓐ / Ⓑ, which is Xbox. On a PlayStation screen
// the prompts have to be ✕ ◯ △ ▢ in Sony's colours, and the mapping is fixed:
// cross confirms, circle backs out. One component so no screen can drift.

export type PsButton = "cross" | "circle" | "triangle" | "square";

const COLOUR: Record<PsButton, string> = {
  cross: "#7aa7ff", circle: "#ff7b8a", triangle: "#5fd6a8", square: "#e88ad0",
};

export default function PsGlyph({ b, size = 1.7 }: { b: PsButton; size?: number }) {
  const s = { fill: "none", stroke: COLOUR[b], strokeWidth: 2.1, strokeLinecap: "round" } as const;
  return (
    <svg viewBox="0 0 24 24" aria-hidden
      style={{ width: `${size}vmin`, height: `${size}vmin`, verticalAlign: "-0.15em", display: "inline-block" }}>
      <circle cx="12" cy="12" r="10.2" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.1" />
      {b === "cross" && <><path {...s} d="M8 8l8 8" /><path {...s} d="M16 8l-8 8" /></>}
      {b === "circle" && <circle {...s} cx="12" cy="12" r="4.6" />}
      {b === "triangle" && <path {...s} strokeLinejoin="round" d="M12 7.2l4.4 8H7.6z" />}
      {b === "square" && <rect {...s} x="7.8" y="7.8" width="8.4" height="8.4" rx="1" />}
    </svg>
  );
}

/** Inline "✕ Open" style prompt. */
export function PsPrompt({ b, children, size = 1.6 }: { b: PsButton; children: React.ReactNode; size?: number }) {
  return (
    <span className="inline-flex items-center" style={{ gap: "0.5vmin" }}>
      <PsGlyph b={b} size={size} />
      <span>{children}</span>
    </span>
  );
}

/**
 * The console's Game Library mark: a grid of title squares with a DualSense
 * tucked under the bottom-right corner, the pad overlapping the grid exactly as
 * Sony draws it.
 */
export function PsLibraryMark({ size = 5 }: { size?: number }) {
  const sq = [
    [3, 4], [12, 4], [21, 4],
    [3, 13], [12, 13], [21, 13],
  ];
  return (
    <svg viewBox="0 0 32 32" aria-hidden style={{ width: `${size}vmin`, height: `${size}vmin`, display: "block" }}>
      {sq.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="8" height="7" rx="0.9" fill="currentColor" />
      ))}
      {/* pad sits over the grid — punch a hole first so the silhouette reads */}
      <g>
        <path
          d="M13.4 18.6h13.2c1.9 0 3 1.1 3.5 2.7l1 3.6c.5 1.8-.6 3.1-2.1 3.1-1.1 0-1.8-.7-2.4-1.6l-.8-1.2h-8.6l-.8 1.2c-.6.9-1.3 1.6-2.4 1.6-1.5 0-2.6-1.3-2.1-3.1l1-3.6c.5-1.6 1.6-2.7 3.5-2.7Z"
          fill="currentColor" stroke="#0b1220" strokeWidth="1.6" strokeLinejoin="round"
        />
        <path d="M17.6 18.6v-1.3h4.8v1.3" fill="currentColor" stroke="#0b1220" strokeWidth="1.6" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
