"use client";

// ATLAS Arcade brand mark — adapted from Uiverse.io (loader by JkHuger).
// 3×3 grid of squares fading in sequence. Recoloured to the theme greys and
// scaled in vmin so it tracks the rest of the launcher. Keyframes are declared
// GLOBAL and the per-square animation (incl. delay) is applied inline —
// styled-jsx scopes keyframe names and strips animation-delay, which breaks the
// stagger if you write it as a scoped rule.

// Cell geometry as a fraction of the mark's box, so `size` scales the whole
// thing (orig px: 10 square, -25 / -5 / +15 offsets across a ~56px box).
const F_S = 1.15 / 5.6;     // square size
const F_NEG = -2.9 / 5.6;   // top/left cell
const F_MID = -0.575 / 5.6; // centre cell
const F_POS = 1.75 / 5.6;   // bottom/right cell

const SQUARES: Array<{ mt: number; ml: number; delay: number; alt: boolean }> = [
  { mt: F_NEG, ml: F_NEG, delay: 0, alt: true },
  { mt: F_NEG, ml: F_MID, delay: 75, alt: true },
  { mt: F_NEG, ml: F_POS, delay: 150, alt: false },
  { mt: F_MID, ml: F_NEG, delay: 225, alt: false },
  { mt: F_MID, ml: F_MID, delay: 300, alt: false },
  { mt: F_MID, ml: F_POS, delay: 375, alt: false },
  { mt: F_POS, ml: F_NEG, delay: 450, alt: false },
  { mt: F_POS, ml: F_MID, delay: 525, alt: false },
  { mt: F_POS, ml: F_POS, delay: 600, alt: false },
];

export default function BrandMark({ size = 4.2 }: { size?: number }) {
  const sq = (F_S * size).toFixed(3);
  return (
    <div style={{ position: "relative", width: `${size}vmin`, height: `${size}vmin`, flex: "none" }}>
      {SQUARES.map((s, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: `${sq}vmin`,
            height: `${sq}vmin`,
            marginTop: `${(s.mt * size).toFixed(3)}vmin`,
            marginLeft: `${(s.ml * size).toFixed(3)}vmin`,
            background: "#e4e4e7",
            borderRadius: "0.12vmin",
            animation: `atlasBrandFade 675ms ease-in-out ${s.delay}ms infinite${s.alt ? " alternate" : ""}`,
          }}
        />
      ))}
      <style jsx global>{`
        @keyframes atlasBrandFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </div>
  );
}
