"use client";

// ATLAS ARCADE — cinematic STORE detail. Full-bleed key art, dark-glass info
// panel, oversized title, a Scenes screenshot rail and (Steam) an inline HLS
// trailer. Matches the mood board: big art + floating glass + one accent.

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { StoreDetail as Detail, StoreItem } from "@/lib/arcadeStore";

const LINE = "rgba(255,255,255,0.09)";
const T1 = "#f4f4f5";
const T2 = "#a1a1aa";
const T3 = "#71717a";
const TINT: Record<Detail["platform"], string> = { steam: "#66c0f4", playstation: "#5b8cff", xbox: "#7bd66a" };
const PLAT: Record<Detail["platform"], string> = { steam: "Steam", playstation: "PlayStation", xbox: "Xbox" };

const HLS_CDN = "https://cdn.jsdelivr.net/npm/hls.js@1.5.15/dist/hls.min.js";
function loadHls(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const w = window as unknown as { Hls?: unknown };
    if (w.Hls) return resolve(w.Hls);
    const s = document.createElement("script"); s.src = HLS_CDN;
    s.onload = () => resolve((window as unknown as { Hls?: unknown }).Hls);
    s.onerror = () => reject(new Error("hls load failed"));
    document.head.appendChild(s);
  });
}

/** The launcher owns the pad and keyboard and drives this screen through these. */
export interface StoreApi { move: (d: 1 | -1) => void; select: () => void; /** true = something on top was closed, stay here. */ back: () => boolean }

export default function StoreDetail({ item, installed, wished, apiRef, onPlay, onWish, onClose }: {
  wished: boolean;
  onWish: (on: boolean) => void;
  item: StoreItem;
  installed: boolean;
  apiRef: RefObject<StoreApi | null>;
  onPlay: () => void;
  onClose: () => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [shot, setShot] = useState<string | null>(null);   // enlarged screenshot
  const [playing, setPlaying] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);   // enlarged scene index
  const videoRef = useRef<HTMLVideoElement>(null);
  const artWrapRef = useRef<HTMLDivElement>(null);                 // parallax layer
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let dead = false;
    setD(null); setPlaying(false); setShot(null);
    fetch(`/api/arcade/store/detail?id=${encodeURIComponent(item.id)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!dead && j?.ok) setD(j.detail); })
      .catch(() => { /* seed data still renders a clean page */ });
    return () => { dead = true; };
  }, [item.id]);

  // Merge: the store card seed renders instantly; the fetch enriches with
  // screenshots / description / trailer where the source provides them. PS's
  // product page is thin server-side, so it leans on the seed and looks right.
  const nonEmpty = (a?: string, b?: string) => (a && a.length ? a : b || "");
  const v = {
    platform: item.platform,
    name: nonEmpty(d?.name, item.name),
    art: nonEmpty(d?.art, item.art),
    description: d?.description || "",
    screenshots: d?.screenshots ?? [],
    trailer: d?.trailer ?? null,
    genres: d?.genres ?? [],
    rating: d?.rating ?? null,
    platforms: d?.platforms ?? [],
    price: nonEmpty(d?.price, item.price),
    origPrice: d?.origPrice ?? item.origPrice,
    discount: d?.discount ?? item.discount,
    badge: d?.badge ?? item.badge,
    url: nonEmpty(d?.url, item.url),
  };
  const shots = v.screenshots.slice(0, 6);

  // Cursor parallax — the hero art leans toward the pointer. Driven imperatively
  // off a ref (rAF-throttled) so pointer moves never re-render the tree.
  const onMove = useCallback((e: React.MouseEvent) => {
    if (rafRef.current) return;
    const cx = e.clientX, cy = e.clientY;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const nx = cx / window.innerWidth - 0.5;
      const ny = cy / window.innerHeight - 0.5;
      const el = artWrapRef.current;
      if (el) el.style.transform = `translate3d(${(-nx * 2.4).toFixed(2)}vmin, ${(-ny * 1.8).toFixed(2)}vmin, 0)`;
    });
  }, []);
  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

  const startTrailer = useCallback(async () => {
    const url = d?.trailer; if (!url) return;
    setPlaying(true);
    const vid = videoRef.current; if (!vid) return;
    if (url.endsWith(".mp4")) { vid.src = url; vid.play().catch(() => {}); return; }
    try {
      const Hls = await loadHls();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const H = Hls as any;
      if (vid.canPlayType("application/vnd.apple.mpegurl")) { vid.src = url; vid.play().catch(() => {}); }
      else if (H?.isSupported()) { const h = new H(); h.loadSource(url); h.attachMedia(vid); h.on(H.Events.MANIFEST_PARSED, () => vid.play().catch(() => {})); }
      else { vid.src = url; vid.play().catch(() => {}); }
    } catch { setPlaying(false); }
  }, [d]);

  const stopTrailer = useCallback(() => {
    setPlaying(false);
    if (videoRef.current) { videoRef.current.pause(); videoRef.current.removeAttribute("src"); }
  }, []);

  const [focus, setFocus] = useState(0);
  const actions = [
    ...(installed ? [{ id: "play", label: "▶ Play", run: onPlay }] : []),
    { id: "store", label: `View in ${v.platform === "xbox" ? "Microsoft" : PLAT[v.platform]} Store ↗`, run: () => { window.open(v.url, "_blank", "noopener"); } },
    { id: "wish", label: wished ? "✓ On your wishlist" : "Add to wishlist", run: () => onWish(!wished) },
    ...(v.trailer ? [{ id: "trailer", label: "▶ Trailer", run: startTrailer }] : []),
  ];
  const at = Math.min(focus, actions.length - 1);
  useEffect(() => {
    apiRef.current = {
      move: (dir) => {
        if (playing) return;
        if (lightbox !== null) setLightbox(Math.max(0, Math.min(shots.length - 1, lightbox + dir)));
        else setFocus(Math.max(0, Math.min(actions.length - 1, at + dir)));
      },
      select: () => { if (!playing && lightbox === null) actions[at]?.run(); },
      back: () => {
        if (playing) { stopTrailer(); return true; }
        if (lightbox !== null) { setLightbox(null); return true; }
        return false;
      },
    };
    return () => { apiRef.current = null; };
  });

  const art = shot || v.art;

  // Wallet-card touch: when the card is on sale, hovering the price flips it to
  // the dollars saved. Parse "$19.99" → 19.99; only flip when there's a real cut.
  const money = (s?: string) => { const m = (s || "").match(/([\d][\d.,]*)/); return m ? parseFloat(m[1].replace(/,/g, "")) : NaN; };
  const saved = (() => { const o = money(v.origPrice), p = money(v.price); return isFinite(o) && isFinite(p) && o > p ? o - p : NaN; })();

  return (
    <div role="dialog" aria-modal="true" aria-label={v.name} className="fixed inset-0 z-40" style={{ background: "#050506" }} onMouseMove={onMove}>
      <style>{`
        @keyframes sd-kburns { from { transform: scale(1.05) translate3d(0,0,0); } to { transform: scale(1.13) translate3d(-1.6%,-1.4%,0); } }
        @keyframes sd-rise { from { opacity: 0; transform: translate3d(0, 2.4vmin, 0); } to { opacity: 1; transform: none; } }
        @keyframes sd-scene-in { from { opacity: 0; transform: translate3d(2vmin, 0, 0); } to { opacity: 1; transform: none; } }
        @keyframes sd-draw { to { stroke-dashoffset: 0; } }
        .sd-kb { animation: sd-kburns 26s ease-in-out infinite alternate; }
        .sd-rise { animation: sd-rise 0.6s cubic-bezier(.2,.7,.2,1) both; }
        .sd-scene { opacity: 0; animation: sd-scene-in 0.5s cubic-bezier(.2,.7,.2,1) both; }
        .sd-price .sd-face, .sd-price .sd-back { transition: opacity .26s ease, transform .26s ease; }
        .sd-price .sd-back { opacity: 0; transform: translateY(28%); pointer-events: none; }
        .sd-price:hover .sd-face { opacity: 0; transform: translateY(-28%); }
        .sd-price:hover .sd-back { opacity: 1; transform: translateY(0); }
        @keyframes sd-lb-in { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: none; } }
        .sd-lb { animation: sd-lb-in 0.22s cubic-bezier(.2,.7,.2,1) both; }
        .sd-scene::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 0 0 rgba(255,255,255,0); transition: box-shadow .18s ease; pointer-events: none; }
        .sd-scene:hover::after { box-shadow: inset 0 0 0 0.2vmin rgba(255,255,255,0.85); }
        @media (prefers-reduced-motion: reduce) {
          .sd-kb, .sd-rise, .sd-scene, .sd-lb { animation: none !important; opacity: 1 !important; }
          .sd-line { stroke-dashoffset: 0 !important; animation: none !important; }
        }
      `}</style>
      {/* full-bleed art — parallax wrapper (imperative transform) holds the ken-burns layer */}
      {art && (
        <div ref={artWrapRef} className="absolute" style={{ inset: "-3vmin", willChange: "transform", transition: "transform 0.2s ease-out" }}>
          <div key={art} className="absolute inset-0 sd-kb" style={{ backgroundImage: `url("${art}")`, backgroundSize: "cover", backgroundPosition: "center", willChange: "transform" }} />
        </div>
      )}
      <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(5,5,6,0.95) 4%, rgba(5,5,6,0.55) 42%, rgba(5,5,6,0.2) 70%, rgba(5,5,6,0.65))" }} />
      {/* ambient accent glow in the platform tint — static gradient, cheap depth */}
      <div className="absolute" style={{ left: "-12vmin", bottom: "-12vmin", width: "54vmin", height: "54vmin", background: `radial-gradient(circle, ${TINT[v.platform]}22, transparent 70%)`, pointerEvents: "none" }} />
      <div className="absolute inset-x-0 bottom-0" style={{ height: "45%", background: "linear-gradient(to top, rgba(5,5,6,0.96), transparent)" }} />

      {/* inline trailer */}
      {playing && (
        <div className="absolute inset-0 z-20" style={{ background: "#000" }}>
          <video ref={videoRef} className="h-full w-full" style={{ objectFit: "contain" }} controls autoPlay playsInline onEnded={() => setPlaying(false)} />
          <button type="button" onClick={stopTrailer} aria-label="Close trailer"
            className="absolute grid place-items-center" style={{ top: "2.4vmin", right: "2.4vmin", width: "4vmin", height: "4vmin", borderRadius: "999px", background: "rgba(20,22,26,0.7)", color: "#fff", border: `1px solid ${LINE}`, fontSize: "1.7vmin" }}>✕</button>
        </div>
      )}

      {/* close */}
      <button type="button" onClick={onClose} aria-label="Back"
        className="absolute z-30 grid place-items-center" style={{ top: "3vmin", left: "3vmin", width: "4.2vmin", height: "4.2vmin", borderRadius: "999px", background: "rgba(20,22,26,0.6)", color: "#fff", border: `1px solid ${LINE}`, fontSize: "2vmin", backdropFilter: "blur(6px)" }}>‹</button>

      {(
        <div className="absolute inset-0 z-10 flex flex-col justify-end" style={{ color: T1, padding: "6vmin 6vmin 5vmin", fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" }}>
          <div className="flex items-end" style={{ gap: "3vmin" }}>
            {/* left: title + info */}
            <div className="sd-rise" style={{ maxWidth: "58%" }}>
              <div className="flex items-center" style={{ gap: "1vmin", marginBottom: "1.4vmin" }}>
                <span className="rounded-full font-semibold" style={{ padding: "0.45vmin 1.3vmin", fontSize: "1.15vmin", lineHeight: 1, background: TINT[v.platform], color: "#0b0b0d" }}>{PLAT[v.platform]}</span>
                {v.rating && <span className="rounded-full font-bold" style={{ padding: "0.45vmin 1.1vmin", fontSize: "1.1vmin", lineHeight: 1, background: "rgba(255,255,255,0.1)", border: `1px solid ${LINE}`, color: "#ffcf4d" }}>★ {v.rating}</span>}
                {v.discount ? <span className="rounded-full font-bold" style={{ padding: "0.45vmin 1.1vmin", fontSize: "1.1vmin", lineHeight: 1, background: "#8ee0a6", color: "#0b0b0d" }}>-{v.discount}% OFF</span> : null}
              </div>

              <div className="font-bold" style={{ fontSize: "5vmin", lineHeight: 1.02, letterSpacing: "-0.01em", textShadow: "0 0.4vmin 2vmin rgba(0,0,0,0.6)" }}>{v.name}</div>

              <svg width="22vmin" height="0.5vmin" viewBox="0 0 300 4" preserveAspectRatio="none" style={{ display: "block", width: "22vmin", height: "0.5vmin", marginTop: "1.2vmin", overflow: "visible" }}>
                <line className="sd-line" x1="0" y1="2" x2="300" y2="2" stroke={TINT[v.platform]} strokeWidth="2" strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 3px ${TINT[v.platform]})`, strokeDasharray: 300, strokeDashoffset: 300, animation: "sd-draw 0.9s ease 0.25s forwards" }} />
              </svg>

              <div className="flex flex-wrap items-center" style={{ gap: "0.8vmin 1.4vmin", marginTop: "1.4vmin", fontSize: "1.3vmin", color: T2 }}>
                {v.platforms.length > 0 && <span>{v.platforms.join(" · ")}</span>}
                {v.genres.length > 0 && <span style={{ color: TINT[v.platform] }}>{v.genres.join(" / ")}</span>}
              </div>

              {v.description && (
                <p style={{ marginTop: "1.6vmin", fontSize: "1.5vmin", lineHeight: 1.55, color: "rgba(244,245,247,0.82)", maxWidth: "62vmin", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{v.description}</p>
              )}

              <div className="flex items-center" style={{ gap: "1.4vmin", marginTop: "2.4vmin" }}>
                {installed ? (
                  <span className="font-bold" style={{ fontSize: "1.9vmin", color: "#8ee0a6" }}>Installed on this PC</span>
                ) : v.badge ? (
                  <span className="font-bold" style={{ fontSize: "1.9vmin", color: "#8ee0a6" }}>{v.badge}</span>
                ) : v.price && isFinite(saved) ? (
                  <span className="sd-price relative inline-block" title="on sale" style={{ minHeight: "2.6vmin", cursor: "default" }}>
                    <span className="sd-face inline-flex items-baseline" style={{ gap: "0.9vmin" }}>
                      {v.origPrice ? <span style={{ fontSize: "1.5vmin", color: T3, textDecoration: "line-through" }}>{v.origPrice}</span> : null}
                      <span className="font-bold" style={{ fontSize: "2.4vmin", color: T1 }}>{v.price}</span>
                    </span>
                    <span className="sd-back absolute left-0 top-0 inline-flex items-baseline whitespace-nowrap font-bold" style={{ fontSize: "2.2vmin", color: "#8ee0a6" }}>
                      Save ${saved.toFixed(2)}
                    </span>
                  </span>
                ) : v.price ? (
                  <span className="flex items-baseline" style={{ gap: "0.9vmin" }}>
                    {v.origPrice ? <span style={{ fontSize: "1.5vmin", color: T3, textDecoration: "line-through" }}>{v.origPrice}</span> : null}
                    <span className="font-bold" style={{ fontSize: "2.4vmin", color: v.price === "Free" ? "#8ee0a6" : T1 }}>{v.price}</span>
                  </span>
                ) : <span style={{ fontSize: "1.5vmin", color: T2 }}>Price not listed</span>}

                {actions.map((a, i) => (
                  <button key={a.id} type="button" onClick={() => { setFocus(i); a.run(); }}
                    className="inline-flex items-center rounded-full font-bold" style={{
                      padding: "1.05vmin 2.8vmin", fontSize: "1.5vmin", lineHeight: 1, cursor: "pointer", border: `1px solid ${LINE}`,
                      background: i === at ? "#fafafa" : "rgba(255,255,255,0.1)", color: i === at ? "#0b0b0d" : T1,
                    }}>{a.label}</button>
                ))}
              </div>
            </div>

            {/* right: Scenes */}
            {shots.length > 0 && (
              <div className="ml-auto flex flex-col" style={{ gap: "1vmin", width: "26vmin" }}>
                <span style={{ fontSize: "1.2vmin", letterSpacing: "0.16em", textTransform: "uppercase", color: T3 }}>Scenes</span>
                <div className="flex flex-col" style={{ gap: "1vmin", maxHeight: "42vmin", overflowY: "auto", scrollbarWidth: "none" }}>
                  {shots.map((s, i) => (
                    <button key={s} type="button" onMouseEnter={() => setShot(s)} onMouseLeave={() => setShot(null)} onClick={() => setLightbox(i)}
                      className="sd-scene relative flex-none overflow-hidden rounded-[1vmin]" style={{ width: "100%", height: "8vmin", border: `1px solid ${LINE}`, cursor: "pointer", animationDelay: `${0.15 + i * 0.07}s` }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s} alt="" className="absolute inset-0 h-full w-full" style={{ objectFit: "cover" }} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* scene lightbox — stays inside the arcade instead of ejecting to a browser tab */}
      {lightbox !== null && shots[lightbox] && (
        <div className="absolute inset-0 z-40 grid place-items-center" style={{ background: "rgba(3,3,5,0.92)" }} onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={shots[lightbox]} src={shots[lightbox]} alt="" className="sd-lb" onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "88%", maxHeight: "80%", objectFit: "contain", borderRadius: "1vmin", boxShadow: "0 2vmin 6vmin rgba(0,0,0,0.6)" }} />
          <button type="button" aria-label="Close" onClick={() => setLightbox(null)}
            className="absolute grid place-items-center" style={{ top: "3vmin", right: "3vmin", width: "4.2vmin", height: "4.2vmin", borderRadius: "999px", background: "rgba(20,22,26,0.7)", color: "#fff", border: `1px solid ${LINE}`, fontSize: "2vmin" }}>✕</button>
          {lightbox > 0 && (
            <button type="button" aria-label="Previous" onClick={(e) => { e.stopPropagation(); setLightbox((n) => (n === null ? n : Math.max(0, n - 1))); }}
              className="absolute grid place-items-center" style={{ left: "3vmin", top: "50%", transform: "translateY(-50%)", width: "5vmin", height: "5vmin", borderRadius: "999px", background: "rgba(20,22,26,0.6)", color: "#fff", border: `1px solid ${LINE}`, fontSize: "2.4vmin" }}>‹</button>
          )}
          {lightbox < shots.length - 1 && (
            <button type="button" aria-label="Next" onClick={(e) => { e.stopPropagation(); setLightbox((n) => (n === null ? n : Math.min(shots.length - 1, n + 1))); }}
              className="absolute grid place-items-center" style={{ right: "3vmin", top: "50%", transform: "translateY(-50%)", width: "5vmin", height: "5vmin", borderRadius: "999px", background: "rgba(20,22,26,0.6)", color: "#fff", border: `1px solid ${LINE}`, fontSize: "2.4vmin" }}>›</button>
          )}
          <div className="absolute" style={{ bottom: "3vmin", left: "50%", transform: "translateX(-50%)", fontSize: "1.3vmin", letterSpacing: "0.08em", color: T2, background: "rgba(10,10,12,0.6)", padding: "0.6vmin 1.4vmin", borderRadius: "999px", border: `1px solid ${LINE}` }}>{lightbox + 1} / {shots.length}</div>
        </div>
      )}
    </div>
  );
}
