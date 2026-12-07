"use client";

// ATLAS ARCADE — Switch tab, Horizon home-menu skin.
//
// Interaction model ported from Adam Argyle's CSS recreation of the Switch
// homescreen (nerdy.dev, codepen.io/argyleink/pen/ByNyvox): a scroll-snapping
// horizontal rail of square tiles, the snapped tile outlined and its title
// floating above, over the console's light-grey chrome with a circular dock
// row along the bottom. Rebuilt here against the arcade's own tile data and
// controller focus model rather than lifted wholesale — no Nintendo assets.
//
// The dock bubbles are wired to real actions, not decoration:
//   News → game news · Shop → the arcade Store tab
//   Album → your screenshots · Controllers → live pad status
//   Theme → light/dark · Power → sleep displays / sleep PC / exit arcade

import { useEffect, useRef, useState } from "react";
import { playSfx } from "@/lib/arcadeSfx";

export interface SwitchGame { id: string; name: string; art: string | null; sub?: string | null; platform?: "switch" | "wiiu"; blocked?: string | null }

// The dock row: label + a tiny inline glyph, so no icon font ships with it.
const DOCK = [
  { key: "news", label: "News", accent: true },
  { key: "shop", label: "Shop" },
  { key: "album", label: "Album" },
  { key: "controllers", label: "Controllers" },
  { key: "theme", label: "Theme" },
  { key: "power", label: "Power" },
];

function Glyph({ k }: { k: string }) {
  const p: Record<string, React.ReactNode> = {
    news: <><rect x="4" y="5" width="16" height="14" rx="1.6" /><path d="M7.5 9.5h9M7.5 13h5.5" /></>,
    shop: <><path d="M6.2 8.4h11.6l-1 10.2H7.2L6.2 8.4Z" /><path d="M9.2 8.4a2.8 2.8 0 0 1 5.6 0" /></>,
    album: <><rect x="4" y="5.5" width="16" height="13" rx="1.6" /><circle cx="9" cy="10" r="1.3" /><path d="m5.5 16.5 4-4.2 3.2 3.2 2.6-2 3.2 3" /></>,
    controllers: <><rect x="3.2" y="8.4" width="17.6" height="7.4" rx="3.7" /><path d="M8 12h.01M16 12h.01" strokeWidth="2.6" strokeLinecap="round" /></>,
    moon: <path d="M20 14.3A8.2 8.2 0 0 1 9.7 4a7.2 7.2 0 1 0 10.3 10.3Z" />,
    sun: <><circle cx="12" cy="12" r="3.6" /><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" /></>,
    power: <><path d="M12 4.2v7.6" /><path d="M7.6 7.3a6.3 6.3 0 1 0 8.8 0" /></>,
  };
  return <svg viewBox="0 0 24 24" width="50%" height="50%" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[k]}</svg>;
}

interface PadState { connected: boolean; name: string | null; battery: number | null; wired: boolean | null }
interface NewsItem { game: string; title: string; date: number; url: string }
interface Shot { name: string; url: string }

export default function SwitchTab({
  games, col, focused, clock, onFocus, onSelect, onShop, onExit,
}: {
  games: SwitchGame[];
  col: number;
  focused: boolean;
  clock: string;
  onFocus: (i: number) => void;
  onSelect: (i: number) => void;
  onShop?: () => void;
  onExit?: () => void;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const mouseNav = useRef(false);   // last focus change came from the mouse
  const sel = games[Math.min(col, Math.max(0, games.length - 1))];

  // Switch-style light/dark toggle, driven off the dock. Persisted so the skin
  // stays whichever way the player left it.
  const [dark, setDark] = useState(false);
  useEffect(() => { try { setDark(localStorage.getItem("atlas.arcade.switch.dark") === "1"); } catch { /* no storage */ } }, []);
  const toggleTheme = () => setDark((v) => { const n = !v; try { localStorage.setItem("atlas.arcade.switch.dark", n ? "1" : "0"); } catch { /* no storage */ } return n; });

  // Dock bubbles → a panel above the dock, or a direct action.
  const [dock, setDock] = useState<string | null>(null);
  const [pad, setPad] = useState<PadState | null>(null);
  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [allSw, setAllSw] = useState(false);      // All Software grid overlay
  const [newsCount, setNewsCount] = useState(0);  // drives the News notification dot

  // Proactive, lightweight news check so the News bubble can wear the orange
  // notification dot like a real Switch — without waiting for the panel to open.
  useEffect(() => {
    fetch("/api/arcade/news", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (Array.isArray(d?.items)) setNewsCount(d.items.length); }).catch(() => {});
  }, []);

  const openDock = (key: string) => {
    if (key === "theme") { playSfx("select", "switch"); toggleTheme(); return; }
    if (key === "shop") { playSfx("select", "switch"); setDock(null); onShop?.(); return; }
    playSfx(dock === key ? "back" : "tab", "switch");
    setDock((d) => (d === key ? null : key));
  };

  // Lazy-load each panel's data the first time it opens.
  useEffect(() => {
    if (!dock) return;
    if (dock === "controllers" && !pad) fetch("/api/arcade/controller", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (d?.ok) setPad({ connected: !!d.connected, name: d.name ?? null, battery: d.battery ?? null, wired: d.wired ?? null }); }).catch(() => {});
    if (dock === "news" && !news) fetch("/api/arcade/news", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (Array.isArray(d?.items)) setNews(d.items.slice(0, 8).map((x: NewsItem) => ({ game: x.game, title: x.title, date: x.date, url: x.url }))); }).catch(() => {});
    if (dock === "album" && !shots) fetch("/api/arcade/album", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (Array.isArray(d?.items)) setShots(d.items); }).catch(() => {});
  }, [dock, pad, news, shots]);

  const power = (action: string, label: string) => {
    setBusy(label);
    fetch("/api/arcade/power", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) })
      .then((r) => r.json()).catch(() => {}).finally(() => { setBusy(null); setDock(null); });
  };

  // Follow the CONTROLLER/keyboard selection into view — but only nudge the
  // minimum ("nearest"), and NOT when the mouse drove the focus. The old code
  // yanked the focused tile to the far-left on every col change, so moving the
  // mouse slid tiles under the cursor → re-focused the next one right → scrolled
  // again: a runaway that forced you right and blocked going left.
  useEffect(() => {
    if (mouseNav.current) { mouseNav.current = false; return; }
    const rail = railRef.current;
    const tile = rail?.children[col] as HTMLElement | undefined;
    tile?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [col]);

  // Let a vertical mouse wheel scroll the rail horizontally, so you can move
  // both directions freely with a plain mouse (no runaway).
  const onWheel = (e: React.WheelEvent) => {
    const rail = railRef.current; if (!rail) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) rail.scrollLeft += e.deltaY;
  };

  const batteryPct = (b: number | null) => b == null ? null : Math.round(b > 1 ? b : b * 100);

  return (
    <div className={`ns${dark ? " dark" : ""}`}>
      <div className="ns-top">
        <div className="ns-avatar" aria-hidden="true">P1</div>
        <div className="ns-status">
          <span className="ns-clock">{clock}</span>
          <svg viewBox="0 0 24 24" width="2vmin" height="2vmin" fill="currentColor" aria-hidden="true">
            <path d="M12 19.5 2 8.5a14 14 0 0 1 20 0L12 19.5Z" opacity="0.9" />
          </svg>
          <span className="ns-batt"><i /></span>
        </div>
      </div>

      <div className="ns-title" key={sel?.id ?? "none"}>{sel?.name ?? "No games yet"}</div>

      <div className="ns-rail" ref={railRef} onWheel={onWheel}>
        {games.map((g, i) => {
          const on = focused && i === col;
          return (
            <button
              key={g.id}
              type="button"
              className={`ns-tile${on ? " on" : ""}`}
              onMouseEnter={() => { mouseNav.current = true; onFocus(i); }}
              onClick={() => { playSfx("select", "switch"); onSelect(i); }}
              aria-label={g.name}
            >
              {g.art
                ? <img src={g.art} alt="" loading="lazy" />
                : <span className="ns-fallback">{g.name}</span>}
            </button>
          );
        })}
        {games.length > 0 && (
          <button type="button" className="ns-all" onClick={() => { playSfx("tab", "switch"); setAllSw(true); }} aria-label="All Software">
            <span className="ns-all-ic" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="42%" height="42%" fill="currentColor">
                {[4, 10, 16].flatMap((y) => [4, 10, 16].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" rx="1" />))}
              </svg>
            </span>
            <span className="ns-all-l">All Software</span>
          </button>
        )}
        {!games.length && <div className="ns-empty">No Switch titles wired up yet.</div>}
      </div>

      {/* dock panel — opens above the dock, click-away closes */}
      {dock && dock !== "theme" && dock !== "shop" && (
        <>
          <div className="ns-scrim" onClick={() => { setDock(null); playSfx("back", "switch"); }} />
          <div className="ns-pop" role="dialog" aria-label={DOCK.find((d) => d.key === dock)?.label}>
            <div className="ns-pop-head">
              <span>{DOCK.find((d) => d.key === dock)?.label}</span>
              <button type="button" className="ns-pop-x" onClick={() => { setDock(null); playSfx("back", "switch"); }} aria-label="Close">✕</button>
            </div>
            <div className="ns-pop-body">
              {dock === "controllers" && (
                pad == null ? <div className="ns-note">Checking…</div>
                  : pad.connected ? (
                    <div className="ns-pad">
                      <div className="ns-pad-name">{pad.name || "Controller"}</div>
                      <div className="ns-pad-row">
                        <span className={`ns-pill ${pad.wired ? "" : "wl"}`}>{pad.wired ? "Wired" : "Wireless"}</span>
                        {batteryPct(pad.battery) != null && <span className="ns-pill">🔋 {batteryPct(pad.battery)}%</span>}
                        <span className="ns-pill ok">Connected</span>
                      </div>
                    </div>
                  ) : <div className="ns-note">No controller connected. Wake a pad or plug one in.</div>
              )}

              {dock === "news" && (
                news == null ? <div className="ns-note">Loading…</div>
                  : news.length === 0 ? <div className="ns-note">No news right now.</div>
                    : (
                      <div className="ns-list">
                        {news.map((n, i) => (
                          <a key={i} className="ns-news" href={n.url} target="_blank" rel="noopener noreferrer" onClick={() => playSfx("select", "switch")}>
                            <span className="ns-news-game">{n.game}</span>
                            <span className="ns-news-title">{n.title}</span>
                          </a>
                        ))}
                      </div>
                    )
              )}

              {dock === "album" && (
                shots == null ? <div className="ns-note">Loading…</div>
                  : shots.length === 0 ? <div className="ns-note">No screenshots yet.</div>
                    : (
                      <div className="ns-grid">
                        {shots.map((s) => (
                          <a key={s.name} className="ns-shot" href={s.url} target="_blank" rel="noopener noreferrer" title={s.name} onClick={() => playSfx("select", "switch")}>
                            <img src={s.url} alt="" loading="lazy" />
                          </a>
                        ))}
                      </div>
                    )
              )}

              {dock === "power" && (
                <div className="ns-power">
                  <button type="button" className="ns-pbtn" disabled={!!busy} onClick={() => power("displays-off", "displays")}>
                    <span>🌙</span> Sleep displays {busy === "displays" && "…"}
                  </button>
                  <button type="button" className="ns-pbtn" disabled={!!busy} onClick={() => power("sleep", "sleep")}>
                    <span>💤</span> Sleep PC {busy === "sleep" && "…"}
                  </button>
                  <button type="button" className="ns-pbtn danger" disabled={!!busy} onClick={() => { playSfx("back", "switch"); setDock(null); onExit?.(); }}>
                    <span>🏠</span> Arcade home
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* All Software — the full library grid, the way a real Switch opens it */}
      {allSw && (
        <div className="ns-allsw" data-native-scroll role="dialog" aria-label="All Software">
          <div className="ns-allsw-head">
            <span>All Software</span>
            <span className="ns-allsw-count">{games.length}</span>
            <button type="button" className="ns-pop-x" onClick={() => { setAllSw(false); playSfx("back", "switch"); }} aria-label="Close">✕</button>
          </div>
          <div className="ns-allsw-grid">
            {games.map((g, i) => (
              <button key={g.id} type="button" className="ns-sw-tile" onClick={() => { playSfx("select", "switch"); setAllSw(false); onSelect(i); }} aria-label={g.name}>
                <span className="ns-sw-art">{g.art ? <img src={g.art} alt="" loading="lazy" /> : <span className="ns-sw-fb">{g.name}</span>}</span>
                <span className="ns-sw-name">{g.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ns-dock">
        {DOCK.map((d) => {
          const isTheme = d.key === "theme";
          const label = isTheme ? (dark ? "Light mode" : "Dark mode") : d.label;
          const open = dock === d.key;
          return (
            <button key={d.key} type="button" className={`ns-dot${d.accent ? " accent" : ""}${open ? " open" : ""}`} title={label} aria-label={label}
              onClick={() => openDock(d.key)}>
              <Glyph k={isTheme ? (dark ? "sun" : "moon") : d.key} />
              {d.key === "news" && newsCount > 0 && <span className="ns-news-dot" aria-hidden="true" />}
              {d.accent && <span className="ns-dot-l">ONLINE</span>}
              {!d.accent && <span className="ns-dot-cap">{label}</span>}
            </button>
          );
        })}
      </div>

      <style jsx>{`
        .ns { --ns-inset: max(var(--rail) + 1vmin, 3.4vmin); --ns-bg: #ebebeb; --ns-text: #2d2d2d; --ns-sub: #6a6a6a; --ns-surface: #fff; --ns-border: #dcdcdc; --ns-tile: #dcdcdc; --ns-title: #2b7fd4; --ns-avatar-border: #d6d6d6; position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--ns-bg); color: var(--ns-text); font-family: var(--mfont-body, system-ui, sans-serif); transition: background 240ms ease, color 240ms ease; }
        .ns.dark { --ns-bg: #232323; --ns-text: #ededed; --ns-sub: #b9b9b9; --ns-surface: #333333; --ns-border: #454545; --ns-tile: #333333; --ns-title: #59c2f0; --ns-avatar-border: #4a4a4a; }

        .ns-top { display: flex; align-items: center; justify-content: space-between; padding: 2.4vmin 3.4vmin 0 var(--ns-inset); }
        .ns-avatar { width: 5vmin; height: 5vmin; border-radius: 50%; display: grid; place-items: center; background: var(--ns-surface); border: 0.3vmin solid var(--ns-avatar-border); font-size: 1.7vmin; font-weight: 800; color: var(--ns-sub); }
        .ns-status { display: flex; align-items: center; gap: 1.4vmin; color: var(--ns-text); }
        .ns-clock { font-size: 2.1vmin; font-weight: 700; letter-spacing: 0.02em; }
        .ns-batt { width: 3.4vmin; height: 1.7vmin; border: 0.28vmin solid var(--ns-text); border-radius: 0.3vmin; position: relative; display: inline-block; }
        .ns-batt::after { content: ""; position: absolute; right: -0.55vmin; top: 0.42vmin; width: 0.28vmin; height: 0.62vmin; background: var(--ns-text); }
        .ns-batt i { position: absolute; inset: 0.22vmin; width: 62%; background: var(--ns-text); border-radius: 0.1vmin; }

        /* Title floats above the snapped tile and re-animates when it changes. */
        .ns-title { padding: 0 3.4vmin 0 var(--ns-inset); margin-top: 4vmin; font-size: 3vmin; font-weight: 700; color: var(--ns-title); animation: ns-title 320ms cubic-bezier(0.16,1,0.3,1) both; }
        @keyframes ns-title { from { opacity: 0; transform: translateY(0.8vmin); } to { opacity: 1; transform: none; } }

        /* margin, NOT padding — padding-left scrolls away with the content and the
   tiles end up sliding under the launcher's vertical tab strip. */
        .ns-rail { display: flex; gap: 2vmin; margin-left: var(--ns-inset); padding: 1.2vmin 3.4vmin 2vmin 0; overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x proximity; scroll-padding-left: 0; scrollbar-width: none; flex: 1; align-items: center; }
        .ns-rail::-webkit-scrollbar { display: none; }

        .ns-tile { flex: 0 0 auto; width: 34vmin; height: 34vmin; scroll-snap-align: start; padding: 0; border: 0.55vmin solid transparent; border-radius: 0.6vmin; background: var(--ns-tile); overflow: hidden; cursor: pointer; transition: transform 220ms cubic-bezier(0.16,1,0.3,1), border-color 160ms ease, box-shadow 220ms ease, background 240ms ease; }
        .ns-tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .ns-fallback { display: grid; place-items: center; width: 100%; height: 100%; padding: 2.4vmin; font-size: 2.2vmin; line-height: 1.3; font-weight: 800; color: var(--ns-sub); text-align: center; overflow-wrap: anywhere; }
        .ns-tile:hover { transform: translateY(-0.6vmin); }
        .ns-tile.on { border-color: #59c2f0; box-shadow: 0 0 0 0.35vmin rgba(89,194,240,0.45), 0 1.6vmin 3.6vmin rgba(0,0,0,0.18); transform: translateY(-0.6vmin); }

        .ns-empty { color: var(--ns-sub); font-size: 2vmin; padding: 4vmin; }

        /* "All Software" — the grid-icon tile that ends the rail, and the full
           library grid it opens, the way a real Switch does. */
        .ns-all { flex: 0 0 auto; width: 34vmin; height: 34vmin; border: 0.5vmin dashed var(--ns-border); border-radius: 0.6vmin; background: transparent; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.6vmin; color: var(--ns-sub); transition: transform 220ms cubic-bezier(0.16,1,0.3,1), border-color 160ms ease, color 160ms ease; }
        .ns-all:hover { transform: translateY(-0.6vmin); border-color: #59c2f0; color: #2b7fd4; }
        .ns-all-ic { width: 12vmin; height: 12vmin; border-radius: 1.4vmin; background: var(--ns-tile); display: grid; place-items: center; }
        .ns-all-l { font-size: 1.9vmin; font-weight: 700; }

        .ns-allsw { position: absolute; inset: 0; z-index: 8; background: var(--ns-bg); display: flex; flex-direction: column; animation: ns-allsw-in 240ms cubic-bezier(0.16,1,0.3,1) both; }
        @keyframes ns-allsw-in { from { opacity: 0; transform: translateY(1.4vmin); } to { opacity: 1; transform: none; } }
        .ns-allsw-head { display: flex; align-items: center; gap: 1.4vmin; padding: 3vmin var(--ns-inset) 1.6vmin; border-bottom: 0.2vmin solid var(--ns-border); }
        .ns-allsw-head > span:first-child { font-size: 2.6vmin; font-weight: 800; }
        .ns-allsw-count { font-size: 1.5vmin; font-weight: 700; color: var(--ns-sub); background: var(--ns-surface); border: 0.2vmin solid var(--ns-border); border-radius: 999px; padding: 0.3vmin 1.2vmin; }
        .ns-allsw-head .ns-pop-x { margin-left: auto; }
        .ns-allsw-grid { flex: 1; overflow-y: auto; padding: 2.4vmin var(--ns-inset) 3vmin; display: grid; grid-template-columns: repeat(auto-fill, minmax(19vmin, 1fr)); gap: 2.2vmin; align-content: start; }
        .ns-sw-tile { background: none; border: none; padding: 0; cursor: pointer; display: flex; flex-direction: column; gap: 0.9vmin; align-items: stretch; }
        .ns-sw-art { position: relative; aspect-ratio: 1; border-radius: 0.6vmin; overflow: hidden; background: var(--ns-tile); border: 0.4vmin solid transparent; display: grid; place-items: center; transition: transform 180ms cubic-bezier(0.16,1,0.3,1), border-color 160ms ease, box-shadow 180ms ease; }
        .ns-sw-tile:hover .ns-sw-art { transform: translateY(-0.5vmin); border-color: #59c2f0; box-shadow: 0 1vmin 2.4vmin rgba(0,0,0,0.18); }
        .ns-sw-art img { width: 100%; height: 100%; object-fit: cover; }
        .ns-sw-fb { padding: 1vmin; font-size: 1.5vmin; font-weight: 800; color: var(--ns-sub); text-align: center; overflow-wrap: anywhere; }
        .ns-sw-name { font-size: 1.4vmin; font-weight: 600; color: var(--ns-text); text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        .ns-dock { display: flex; justify-content: center; align-items: center; gap: 2vmin; padding: 1.6vmin 0 calc(2.4vmin + env(safe-area-inset-bottom, 0px)); }
        .ns-dot { position: relative; width: 6.4vmin; height: 6.4vmin; border-radius: 50%; display: grid; place-items: center; background: var(--ns-surface); border: 0.28vmin solid var(--ns-border); color: var(--ns-sub); cursor: pointer; transition: transform 180ms cubic-bezier(0.16,1,0.3,1), border-color 160ms ease, color 160ms ease, background 240ms ease; }
        .ns-dot:hover { transform: translateY(-0.5vmin) scale(1.06); border-color: #59c2f0; color: #2b7fd4; }
        .ns-dot.open { border-color: #59c2f0; color: #2b7fd4; transform: translateY(-0.5vmin) scale(1.06); box-shadow: 0 0 0 0.3vmin rgba(89,194,240,0.35); }
        .ns-dot.accent { background: #e60012; border-color: #e60012; color: #fff; }
        .ns-dot.accent:hover, .ns-dot.accent.open { color: #fff; }
        .ns-dot-l { position: absolute; bottom: 0.7vmin; font-size: 0.9vmin; font-weight: 800; letter-spacing: 0.06em; }
        /* Label floats ABOVE the bubble (the dock sits at the screen's edge) and
           only for the focused/hovered one — the way the real bottom bar names
           the icon you're on. */
        .ns-dot-cap { position: absolute; top: -2.6vmin; font-size: 1.15vmin; font-weight: 700; letter-spacing: 0.02em; color: var(--ns-text); white-space: nowrap; opacity: 0; transition: opacity 140ms ease; pointer-events: none; }
        .ns-dot:hover .ns-dot-cap, .ns-dot.open .ns-dot-cap { opacity: 1; }
        .ns-news-dot { position: absolute; top: 0.5vmin; right: 0.5vmin; width: 1.5vmin; height: 1.5vmin; border-radius: 50%; background: #f0a020; border: 0.25vmin solid var(--ns-surface); }

        /* ── dock panel ── */
        .ns-scrim { position: absolute; inset: 0; z-index: 6; background: transparent; }
        .ns-pop { position: absolute; z-index: 7; left: 50%; bottom: 12vmin; transform: translateX(-50%);
          width: min(64vmin, 78%); max-height: 46vmin; display: flex; flex-direction: column;
          background: var(--ns-surface); color: var(--ns-text); border: 0.28vmin solid var(--ns-border);
          border-radius: 1.6vmin; box-shadow: 0 2vmin 6vmin rgba(0,0,0,0.28); overflow: hidden;
          animation: ns-pop 220ms cubic-bezier(0.16,1,0.3,1) both; }
        @keyframes ns-pop { from { opacity: 0; transform: translate(-50%, 1.4vmin); } to { opacity: 1; transform: translate(-50%, 0); } }
        .ns-pop-head { display: flex; align-items: center; justify-content: space-between; padding: 1.4vmin 1.8vmin; border-bottom: 0.2vmin solid var(--ns-border); font-size: 1.7vmin; font-weight: 800; letter-spacing: 0.02em; }
        .ns-pop-x { width: 3vmin; height: 3vmin; border-radius: 50%; border: none; background: var(--ns-bg); color: var(--ns-sub); cursor: pointer; font-size: 1.4vmin; line-height: 1; display: grid; place-items: center; }
        .ns-pop-x:hover { color: #e60012; }
        .ns-pop-body { padding: 1.6vmin 1.8vmin; overflow-y: auto; }
        .ns-note { color: var(--ns-sub); font-size: 1.7vmin; padding: 1vmin 0; }

        .ns-list { display: flex; flex-direction: column; gap: 0.9vmin; }
        .ns-row { display: flex; align-items: center; gap: 1.2vmin; padding: 0.7vmin 0; }
        .ns-dotp { width: 1.1vmin; height: 1.1vmin; border-radius: 50%; background: var(--ns-sub); opacity: 0.5; flex: 0 0 auto; }
        .ns-dotp.on { background: #3ad07a; opacity: 1; box-shadow: 0 0 1.2vmin rgba(58,208,122,0.8); }
        .ns-row-name { font-size: 1.8vmin; font-weight: 700; }
        .ns-row-sub { margin-left: auto; font-size: 1.4vmin; color: var(--ns-sub); }

        .ns-news { display: flex; flex-direction: column; gap: 0.2vmin; padding: 0.9vmin 1vmin; border-radius: 0.9vmin; text-decoration: none; color: inherit; transition: background 140ms ease; }
        .ns-news:hover { background: var(--ns-bg); }
        .ns-news-game { font-size: 1.3vmin; font-weight: 800; color: var(--ns-title); letter-spacing: 0.02em; }
        .ns-news-title { font-size: 1.65vmin; }

        .ns-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1vmin; }
        .ns-shot { display: block; aspect-ratio: 16 / 9; border-radius: 0.8vmin; overflow: hidden; border: 0.18vmin solid var(--ns-border); }
        .ns-shot img { width: 100%; height: 100%; object-fit: cover; display: block; }

        .ns-pad { display: flex; flex-direction: column; gap: 1.2vmin; }
        .ns-pad-name { font-size: 2vmin; font-weight: 800; }
        .ns-pad-row { display: flex; gap: 0.8vmin; flex-wrap: wrap; }
        .ns-pill { font-size: 1.4vmin; font-weight: 700; padding: 0.5vmin 1.1vmin; border-radius: 999px; background: var(--ns-bg); color: var(--ns-sub); }
        .ns-pill.ok { background: rgba(58,208,122,0.16); color: #2a9d5b; }
        .ns-pill.wl { background: rgba(89,194,240,0.16); color: #2b7fd4; }

        .ns-power { display: flex; flex-direction: column; gap: 1vmin; }
        .ns-pbtn { display: flex; align-items: center; gap: 1.2vmin; padding: 1.3vmin 1.6vmin; border-radius: 1vmin; border: 0.2vmin solid var(--ns-border); background: var(--ns-bg); color: var(--ns-text); font-size: 1.8vmin; font-weight: 700; cursor: pointer; transition: border-color 140ms ease, background 140ms ease; text-align: left; }
        .ns-pbtn span { font-size: 2vmin; }
        .ns-pbtn:hover:not(:disabled) { border-color: #59c2f0; }
        .ns-pbtn:disabled { opacity: 0.5; cursor: default; }
        .ns-pbtn.danger:hover:not(:disabled) { border-color: #e60012; color: #e60012; }

        @media (prefers-reduced-motion: reduce) {
          .ns-title, .ns-tile, .ns-dot, .ns-pop { animation: none !important; transition: none !important; }
        }
      `}</style>
    </div>
  );
}
