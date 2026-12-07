"use client";

// ATLAS ARCADE — STORE. Steam + PlayStation + Xbox in one page, built in the
// Home tab's dark-glass language: translucent panels, white accents, platform
// tints, readable type. A cinematic hero on top (platform glow + position dots),
// sectioned rails of glass cards below. Data is real + auto-updating
// (/api/arcade/store). Mouse hovers/clicks; controller walks rails + cards.

import { useEffect, useMemo, useRef, useState } from "react";
import { Tell, TellStyles, type Live } from "./HomeTab";
import type { StoreRow, StoreItem } from "@/lib/arcadeStore";

// ── Home's glass tokens ─────────────────────────────────────────────
const PANEL = "rgba(255,255,255,0.045)";
const PANEL_HI = "rgba(255,255,255,0.08)";
const LINE = "rgba(255,255,255,0.09)";
const T1 = "#f4f4f5";
const T2 = "#a1a1aa";
const T3 = "#71717a";
const GREEN = "#8ee0a6";

const fallback = (seed: string) => {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) & 0xffff;
  return `linear-gradient(150deg, hsl(220 8% ${15 + (h % 10)}%), hsl(224 10% ${5 + (h % 5)}%))`;
};
const img = (url: string, seed: string) => ({
  backgroundImage: `url("${url}"), ${fallback(seed)}`,
  backgroundSize: "cover", backgroundPosition: "center",
});

const PLAT_LABEL: Record<StoreItem["platform"], string> = { steam: "Steam", playstation: "PlayStation", xbox: "Xbox" };
const PLAT_TINT: Record<StoreItem["platform"], string> = { steam: "#66c0f4", playstation: "#5b8cff", xbox: "#7bd66a" };

function Price({ it, big }: { it: StoreItem; big?: boolean }) {
  const s = big ? 1.5 : 1.2;
  if (it.badge) return <span style={{ fontSize: `${s}vmin`, fontWeight: 800, color: it.badge === "Coming Soon" ? T2 : GREEN, letterSpacing: "0.01em" }}>{it.badge}</span>;
  if (!it.price) return null;
  return (
    <span className="flex items-baseline" style={{ gap: `${s * 0.5}vmin` }}>
      {it.origPrice ? <span style={{ fontSize: `${s * 0.82}vmin`, color: T3, textDecoration: "line-through" }}>{it.origPrice}</span> : null}
      <span style={{ fontSize: `${s}vmin`, fontWeight: 800, color: it.price === "Free" ? GREEN : T1 }}>{it.price}</span>
    </span>
  );
}

export default function StoreTab({ rows, clock, fresh, focus, isInstalled, onOpen, onFocus }: {
  isInstalled: (id: string) => boolean;
  rows: StoreRow[];
  clock: string;
  fresh?: Live | null;
  focus: { on: boolean; rail: number; col: number };
  onOpen: (it: StoreItem) => void;
  onFocus: (rail: number, col: number) => void;
}) {
  // Rotating hero — best live discount across every source; yields while browsing.
  const heroPool = useMemo(() => {
    const all = rows.flatMap((r) => r.items);
    const deals = all.filter((i) => i.discount).sort((a, b) => (b.discount ?? 0) - (a.discount ?? 0));
    return (deals.length ? deals : all).slice(0, 8);
  }, [rows]);
  const [spot, setSpot] = useState(0);
  useEffect(() => {
    if (heroPool.length < 2 || focus.on) return;
    const t = setInterval(() => setSpot((s) => (s + 1) % heroPool.length), 7000);
    return () => clearInterval(t);
  }, [heroPool.length, focus.on]);

  const focusedItem = focus.on ? rows[focus.rail]?.items[focus.col] : undefined;
  const heroIdx = focusedItem ? -1 : spot % Math.max(1, heroPool.length);
  const hero = focusedItem ?? heroPool[heroIdx] ?? rows[0]?.items[0];
  const now = useStoreClock(!!fresh?.stale);

  const railRefs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (!focus.on) return;
    const card = railRefs.current[focus.rail]?.children[focus.col] as HTMLElement | undefined;
    card?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [focus.on, focus.rail, focus.col]);

  if (!rows.length) {
    return (
      <div className="absolute bottom-0 left-[10vmin] right-0 top-0 z-10 grid place-items-center" style={{ color: T3, fontSize: "1.5vmin" }}>
        {fresh?.stale ? "Couldn't reach the stores — nothing cached yet." : "Loading the stores…"}
      </div>
    );
  }

  const heroTint = hero ? PLAT_TINT[hero.platform] : "#fff";

  return (
    <div className="absolute bottom-0 left-[10vmin] right-0 top-0 z-10 flex flex-col" style={{ color: T1, gap: "1.9vmin", padding: "2.4vmin 2.8vmin 2.6vmin", fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
      <style jsx global>{`
        .st-card { position: relative; flex: none; overflow: hidden; border-radius: 1.3vmin; cursor: pointer;
          border: 1px solid ${LINE}; background: #101216;
          transition: transform .2s cubic-bezier(.2,.7,.3,1), box-shadow .2s ease, border-color .2s ease; }
        .st-card:hover { transform: translateY(-0.7vmin); border-color: rgba(255,255,255,.55); }
        /* one delight: a soft light sweep across the art on hover */
        .st-card::after { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: 0;
          background: linear-gradient(115deg, transparent 40%, rgba(255,255,255,.14) 50%, transparent 60%);
          transform: translateX(-40%); transition: opacity .25s ease; }
        .st-card:hover::after { opacity: 1; animation: stSheen .55s ease; }
        @keyframes stSheen { from { transform: translateX(-40%); } to { transform: translateX(40%); } }
        .st-scroll { scrollbar-width: none; }
        .st-scroll::-webkit-scrollbar { width: 0; height: 0; }
        @keyframes stFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes stDot { 0%,100% { opacity: .4 } 50% { opacity: 1 } }
      `}</style>
      <TellStyles />

      {/* ── header ── */}
      <div className="flex flex-none items-end gap-[1.4vmin]">
        <div className="text-[2.3vmin] font-bold leading-none">Store</div>
        <div className="text-[1.2vmin] pb-[0.2vmin]" style={{ color: T3, letterSpacing: "0.02em" }}>Steam · PlayStation · Xbox</div>
        <div className="ml-auto flex items-center gap-[1.1vmin] pb-[0.1vmin]">
          <Tell f={fresh} now={now} />
          <span className="text-[1.4vmin] font-semibold" style={{ color: T2, fontVariantNumeric: "tabular-nums" }}>{clock}</span>
        </div>
      </div>

      {/* ── hero ── */}
      {hero && (
        <button type="button" onClick={() => onOpen(hero)}
          className="relative flex-none overflow-hidden text-left"
          style={{ height: "25vmin", borderRadius: "2vmin", border: `1px solid ${LINE}`, boxShadow: `0 1.6vmin 4vmin -1.4vmin ${heroTint}66, inset 0 0 0 1px rgba(255,255,255,0.04)` }}>
          <div key={hero.id} className="absolute inset-0" style={{ ...img(hero.art, hero.name), animation: "stFade .55s ease" }} />
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(8,9,12,0.95) 4%, rgba(8,9,12,0.55) 46%, rgba(8,9,12,0.1) 78%)" }} />
          <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: "linear-gradient(to top, rgba(8,9,12,0.9), transparent)" }} />
          {/* platform-tint edge glow */}
          <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 8vmin -2vmin ${heroTint}`, borderRadius: "2vmin" }} />

          <div className="absolute left-[2.4vmin] top-[2.2vmin] flex items-center gap-[0.9vmin]">
            <span className="rounded-full font-bold" style={{ padding: "0.5vmin 1.3vmin", fontSize: "1.15vmin", lineHeight: 1, background: heroTint, color: "#0b0b0d" }}>{PLAT_LABEL[hero.platform]}</span>
            {hero.discount ? <span className="rounded-full font-extrabold" style={{ padding: "0.5vmin 1.2vmin", fontSize: "1.15vmin", lineHeight: 1, background: GREEN, color: "#0b0b0d", animation: "stDot 2.6s ease-in-out infinite" }}>−{hero.discount}% OFF</span> : null}
          </div>

          <div className="absolute bottom-[2.4vmin] left-[2.4vmin] max-w-[64%]">
            <div className="font-extrabold leading-[1.02]" style={{ fontSize: "3.8vmin", textShadow: "0 0.3vmin 2vmin rgba(0,0,0,0.6)" }}>{hero.name}</div>
            <div className="mt-[1.3vmin] flex items-center gap-[1.6vmin]">
              <Price it={hero} big />
              <span className="inline-flex items-center rounded-full font-bold" style={{ padding: "0.95vmin 2.8vmin", fontSize: "1.45vmin", lineHeight: 1, gap: "0.6vmin", background: "#fafafa", color: "#0b0b0d" }}>{isInstalled(hero.id) ? "Installed · See details" : "See details"}</span>
            </div>
          </div>

          {/* rotation dots */}
          {!focus.on && heroPool.length > 1 && (
            <div className="absolute bottom-[2.6vmin] right-[2.6vmin] flex" style={{ gap: "0.5vmin" }}>
              {heroPool.map((_, i) => (
                <span key={i} style={{ width: i === heroIdx ? "1.7vmin" : "0.55vmin", height: "0.55vmin", borderRadius: "999px", background: i === heroIdx ? "#fafafa" : "rgba(255,255,255,0.35)", transition: "width .3s ease, background .3s ease" }} />
              ))}
            </div>
          )}
        </button>
      )}

      {/* ── rails ── */}
      <div className="st-scroll flex min-h-0 flex-1 flex-col" style={{ gap: "1.9vmin", overflowY: "auto" }}>
        {rows.map((row, ri) => {
          const tint = PLAT_TINT[row.platform];
          return (
            <div key={row.key} className="flex-none">
              <div className="mb-[1vmin] flex items-center gap-[1vmin]">
                <span style={{ width: "0.35vmin", height: "1.7vmin", borderRadius: "999px", background: tint }} />
                <span className="text-[1.7vmin] font-bold" style={{ color: T1 }}>{row.title}</span>
                <span className="text-[1.15vmin] font-semibold" style={{ color: T3 }}>{row.items.length}</span>
              </div>
              <div ref={(el) => { railRefs.current[ri] = el; }}
                className="st-scroll flex" style={{ gap: "1.5vmin", overflowX: "auto", paddingBottom: "0.6vmin", paddingTop: "0.7vmin" }}>
                {row.items.map((it, ci) => {
                  const foc = focus.on && focus.rail === ri && focus.col === ci;
                  return (
                    <div key={it.id} onClick={() => onOpen(it)} onMouseEnter={() => onFocus(ri, ci)}
                      className="st-card"
                      style={{
                        width: "18.5vmin", height: "10.6vmin", ...img(it.art, it.name),
                        borderColor: foc ? "rgba(255,255,255,0.85)" : LINE,
                        transform: foc ? "translateY(-0.7vmin)" : undefined,
                        boxShadow: foc ? `0 1.4vmin 3.4vmin -0.6vmin rgba(0,0,0,0.7), 0 0 0 0.22vmin ${tint}` : undefined,
                      }}>
                      {it.discount ? (
                        <div className="absolute font-extrabold" style={{ top: "0.7vmin", right: "0.7vmin", padding: "0.28vmin 0.72vmin", borderRadius: "0.6vmin", fontSize: "1.05vmin", lineHeight: 1, background: GREEN, color: "#0b0b0d" }}>−{it.discount}%</div>
                      ) : null}
                      {/* readable bottom scrim + name/price — always legible over busy art */}
                      <div className="absolute inset-x-0 bottom-0" style={{ padding: "1.4vmin 1vmin 0.85vmin", background: "linear-gradient(to top, rgba(6,7,10,0.96) 12%, rgba(6,7,10,0.6) 55%, transparent)" }}>
                        <div className="truncate font-bold" style={{ fontSize: "1.28vmin", lineHeight: 1.2 }}>{it.name}</div>
                        <div className="mt-[0.4vmin] flex items-center" style={{ gap: "0.7vmin" }}>
                          {isInstalled(it.id) ? <span style={{ fontSize: "1.2vmin", fontWeight: 800, color: GREEN }}>Installed</span> : <Price it={it} />}
                          {it.badge ? null : it.discount && it.origPrice ? <span className="ml-auto rounded-[0.4vmin] font-bold" style={{ background: PANEL_HI, border: `1px solid ${LINE}`, padding: "0.1vmin 0.5vmin", fontSize: "0.9vmin", color: T2 }}>deal</span> : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function useStoreClock(any: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!any) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [any]);
  return now;
}
