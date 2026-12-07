"use client";

// ATLAS ARCADE — PSN trophies: level, totals and progress per game.
// Loads only when opened, so a trophy problem never touches launching.
// The launcher owns the pad and keyboard and drives this through `apiRef`.

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { PsnEarned, PsnTrophySummary, PsnTrophyTitle } from "@/lib/psn";

export interface TrophyApi { move: (d: number) => void; select: () => void }

type Load =
  | { s: "loading" }
  | { s: "error"; msg: string }
  | { s: "ready"; summary: PsnTrophySummary; titles: PsnTrophyTitle[] };

const KINDS = [
  { k: "platinum", label: "Platinum", color: "#b9d8ff" },
  { k: "gold", label: "Gold", color: "#f5c542" },
  { k: "silver", label: "Silver", color: "#cfd6df" },
  { k: "bronze", label: "Bronze", color: "#d9935c" },
] as const;

function Tally({ earned, defined, size }: { earned: PsnEarned; defined?: PsnEarned; size: string }) {
  return (
    <span className="flex flex-wrap" style={{ gap: "0.6vmin 2vmin", fontSize: size }}>
      {KINDS.map(({ k, label, color }) => (
        <span key={k} style={{ color }}>{label} <b style={{ color: "#fff" }}>{earned[k]}{defined ? ` of ${defined[k]}` : ""}</b></span>
      ))}
    </span>
  );
}

export default function TrophyView({ apiRef, onClose }: { apiRef: RefObject<TrophyApi | null>; onClose: () => void }) {
  const [data, setData] = useState<Load>({ s: "loading" });
  const [focus, setFocus] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  const load = useCallback(() => {
    setData({ s: "loading" });
    fetch("/api/arcade/psn/trophies", { cache: "no-store" }).then((r) => r.json())
      .then((d) => setData(d?.ok
        ? { s: "ready", summary: d.summary, titles: d.titles ?? [] }
        : { s: "error", msg: d?.linked === false ? "Link your PlayStation account to see your trophies." : d?.error || "PlayStation didn't answer." }))
      .catch(() => setData({ s: "error", msg: "Arcade's server didn't answer." }));
  }, []);
  useEffect(load, [load]);

  const titles = data.s === "ready" ? data.titles : [];
  const toggle = (i: number) => { setFocus(i); setOpen((o) => (o === i ? null : i)); };

  useEffect(() => {
    apiRef.current = {
      move: (d) => {
        if (!titles.length) return;
        const n = Math.max(0, Math.min(titles.length - 1, focus + d));
        setFocus(n); rows.current[n]?.scrollIntoView({ block: "nearest" });
      },
      select: () => { if (data.s === "error") load(); else if (titles.length) toggle(focus); },
    };
    return () => { apiRef.current = null; };
  });

  const btn = { padding: "1.1vmin 2.4vmin", borderRadius: "1vmin", fontSize: "1.6vmin", fontWeight: 700, cursor: "pointer", border: "1px solid rgba(255,255,255,0.2)" } as const;
  return (
    <div role="dialog" aria-modal="true" aria-label="Trophies" data-native-scroll className="fixed inset-0 z-40 flex flex-col"
      style={{ background: "linear-gradient(160deg, #0d2f54, #050c16 60%)", padding: "6vmin 14vmin 4vmin" }}>
      <div className="flex items-center" style={{ gap: "2vmin" }}>
        <div style={{ fontSize: "4vmin", fontWeight: 700 }}>Trophies</div>
        <button type="button" onClick={onClose} style={{ ...btn, marginLeft: "auto", background: "rgba(255,255,255,0.1)", color: "#fff" }}>Ⓑ Close</button>
      </div>

      {data.s === "loading" && <div role="status" style={{ marginTop: "3vmin", fontSize: "1.8vmin", color: "#b6c6d8" }}>Loading your trophies…</div>}
      {data.s === "error" && (
        <div role="alert" style={{ marginTop: "3vmin" }}>
          <div style={{ fontSize: "1.9vmin", color: "#ffb4b4" }}>{data.msg}</div>
          <button type="button" onClick={load} style={{ ...btn, marginTop: "2vmin", background: "#f2f5f9", color: "#08111c" }}>Ⓐ Try again</button>
        </div>
      )}
      {data.s === "ready" && (
        <>
          <div className="flex flex-wrap items-baseline" style={{ gap: "1vmin 4vmin", marginTop: "1.6vmin" }}>
            <span style={{ fontSize: "2.4vmin", fontWeight: 700 }}>Level {data.summary.level}</span>
            <span style={{ fontSize: "1.7vmin", color: "#b6c6d8" }}>{data.summary.progress}% to the next level</span>
            <Tally earned={data.summary.earned} size="1.7vmin" />
          </div>
          <div className="flex-1 overflow-y-auto" style={{ marginTop: "2.4vmin", minHeight: 0 }}>
            {!titles.length && <div style={{ fontSize: "1.8vmin", color: "#b6c6d8" }}>No games with trophies yet.</div>}
            {titles.map((t, i) => (
              <button key={`${t.name}-${t.platform}-${i}`} ref={(el) => { rows.current[i] = el; }} type="button" aria-expanded={open === i} onClick={() => toggle(i)}
                className="flex w-full items-center text-left"
                style={{
                  gap: "2vmin", padding: "1.2vmin 1.4vmin", borderRadius: "1vmin", cursor: "pointer", color: "#fff",
                  background: i === focus ? "rgba(255,255,255,0.12)" : "transparent",
                  border: `1px solid ${i === focus ? "rgba(255,255,255,0.5)" : "transparent"}`,
                }}>
                {t.icon
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={t.icon} alt="" loading="lazy" className="flex-none" style={{ width: "7vmin", height: "7vmin", objectFit: "contain" }} />
                  : <span className="flex-none" style={{ width: "7vmin", height: "7vmin", borderRadius: "0.8vmin", background: "rgba(255,255,255,0.1)" }} />}
                <span className="flex-1" style={{ minWidth: 0 }}>
                  <span className="block" style={{ fontSize: "1.9vmin", fontWeight: 600 }}>{t.name}</span>
                  <span className="block" style={{ margin: "0.8vmin 0", height: "0.6vmin", borderRadius: "999px", background: "rgba(255,255,255,0.14)" }}>
                    <span className="block h-full" style={{ width: `${t.progress}%`, borderRadius: "999px", background: "#fff" }} />
                  </span>
                  {open === i && <Tally earned={t.earned} defined={t.defined} size="1.6vmin" />}
                </span>
                <span className="flex-none text-right" style={{ fontSize: "1.7vmin" }}>{t.progress}%<span className="block" style={{ fontSize: "1.4vmin", color: "#b6c6d8" }}>{t.platform}</span></span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
