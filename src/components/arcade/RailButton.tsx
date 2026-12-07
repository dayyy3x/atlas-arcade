"use client";

// ATLAS ARCADE — one sidebar button. Dark tile at rest; hover, focus and the open
// section use that console's own color, so you can tell where you are at a glance.

import type { ReactNode } from "react";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const RAIL_ICONS: Record<string, ReactNode> = {
  main: <><path {...S} d="M4 11 12 4l8 7" /><path {...S} d="M6 9.5V20h12V9.5" /><path {...S} d="M10 20v-5.5h4V20" /></>,
  store: <><path {...S} d="M5.5 8.5h13l1 11.5h-15z" /><path {...S} d="M8.8 11V7.4a3.2 3.2 0 0 1 6.4 0V11" /></>,
  tuck: <><path {...S} d="M4 5h16v14H4zM9.5 5v14" /><path {...S} d="m16 9.5-2.5 2.5 2.5 2.5" /></>,
  pin: <><path {...S} d="M4 5h16v14H4zM9.5 5v14" /><path {...S} d="m13.5 9.5 2.5 2.5-2.5 2.5" /></>,
  health: <path {...S} d="M3 12h4l2.5-6 4.5 12 2.5-6H21" />,
};

/** Shared look for every sidebar button and every main action button. `--accent` is the open section's color. */
export function RailStyles() {
  return (
    <style>{`
      @property --rail { syntax: "<length>"; inherits: true; initial-value: 0px; }
      #arcade-root { transition: --rail .24s ease; }
      .rail { transition: transform .24s ease, visibility 0s; }
      .rail[data-shown="0"] { transform: translateX(-100%); visibility: hidden; transition: transform .24s ease, visibility 0s .24s; }
      .rail[data-over="1"] { background: rgba(12,13,18,.94); box-shadow: 0 0 4vmin rgba(0,0,0,.6); }
      .rail-tab { position: absolute; left: 0; top: 50%; display: grid; place-items: center; width: 1.9vmin; height: 9vmin; transform: translateY(-50%); border-radius: 0 1vmin 1vmin 0;
        color: #fff; background: rgba(22,24,30,.9); border: 1px solid rgba(255,255,255,.28); border-left: 0; cursor: pointer; }
      .rail-tab:hover, .rail-tab:focus-visible { border-color: var(--accent); outline: none; box-shadow: 0 0 1.6vmin -0.2vmin var(--accent); }
      .rail-b { position: relative; display: grid; flex: none; place-items: center; width: 5vmin; height: 5vmin; border-radius: 1.6vmin; cursor: pointer;
        color: rgba(255,255,255,.72); background: rgba(22,24,30,.86); border: 1px solid rgba(255,255,255,.13);
        transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease, color .16s ease; }
      .rail-b img { opacity: .72; transition: opacity .16s ease; }
      .rail-b:hover, .rail-b[data-focus="1"], .rail-b:focus-visible { color: #fff; border-color: var(--glow); box-shadow: 0 0 0 1px var(--glow), 0 0 1.8vmin -0.2vmin var(--glow); outline: none; }
      .rail-b[data-focus="1"], .rail-b:focus-visible { transform: scale(1.07); box-shadow: 0 0 0 2px var(--glow), 0 0 2.2vmin 0 var(--glow); }
      .rail-b[data-on="1"] { color: #fff; background: #3a3d46; border-color: var(--glow); }
      .rail-b:hover img, .rail-b[data-focus="1"] img, .rail-b[data-on="1"] img { opacity: 1; }
      .rail-b:active { transform: translateY(2px); box-shadow: inset 0 0.3vmin 0.8vmin rgba(0,0,0,.6); }
      .act-b { border: 2px solid transparent; transition: transform .16s ease, box-shadow .16s ease, filter .16s ease; cursor: pointer; }
      .act-main { background: var(--accent); color: #07101c; }
      .act-side { background: rgba(10,12,18,.5); border-color: var(--accent); color: #fff; }
      .act-b:hover:not(:disabled), .act-b:focus-visible { transform: translateY(-2px); filter: brightness(1.08); outline: none; box-shadow: 0 0 0 2px #0b0d12, 0 0 0 4px var(--accent), 0 0 2.2vmin -0.4vmin var(--accent); }
      .act-b:active:not(:disabled) { transform: translateY(2px); box-shadow: inset 0 0.3vmin 0.8vmin rgba(0,0,0,.4); }
      .act-b:disabled { background: #4a4d55; color: #c9ccd3; cursor: default; }
      @media (prefers-reduced-motion: reduce) { #arcade-root, .rail, .rail[data-shown="0"] { transition: none; } .act-b, .act-b:hover, .act-b:active { transition: none; transform: none !important; } .rail-b { transition: none; } .rail-b[data-focus="1"] { transform: none; } }
    `}</style>
  );
}

export default function RailButton({ label, title, glow = "#ffffff", on = false, focus = false, pressed, onClick, children }: {
  label: string;
  title?: string;
  /** The color used for hover, focus and the open section. */
  glow?: string;
  on?: boolean;
  /** The controller highlight is here. */
  focus?: boolean;
  /** For switches: whether it's turned on. */
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="rail-b" data-on={on ? "1" : "0"} data-focus={focus ? "1" : "0"} title={title ?? label} aria-label={label}
      aria-current={on ? "page" : undefined} aria-pressed={pressed}
      // A mouse click shouldn't leave a focus ring behind; keyboard focus stays.
      onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); onClick(); }} style={{ ["--glow" as string]: glow }}>
      {children}
    </button>
  );
}
