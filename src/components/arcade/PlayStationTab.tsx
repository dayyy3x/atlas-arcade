"use client";

// ATLAS ARCADE — PlayStation tab, laid out as the PS5 home screen.
//
// Remote Play is a native app and can't render inside a web page, so instead of
// embedding the PS5 we rebuild its dashboard: Games/Media header, the top icon
// rail where the focused tile grows into a labelled card, full-bleed hero art
// on the right, the "Official news from PlayStation" block, and the landscape
// card row along the bottom.
//
// The news block and card row are REAL — the public PlayStation.Blog feed, same
// content the console shows. Game tiles stay empty until a PSN token exists;
// this screen doesn't invent a library it can't read.

import { useCallback, useEffect, useState, type RefObject } from "react";
import { PsPrompt, PsLibraryMark } from "./PsGlyph";
import { usePoll, REFRESH } from "@/lib/usePoll";

export interface PsTile {
  id: string;
  name: string;
  sub: string;
  art?: string | null;
  glyph?: string;
  /** false = present but unusable (not installed / not linked). */
  ready: boolean;
  action: string;
  /** Tiles that just open a public web page rather than launching anything. */
  url?: string;
  /** Drawn mark instead of an emoji glyph. */
  mark?: "library";
}

interface PsPost { title: string; link: string; date: string; excerpt: string; image: string | null }

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : d.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" });
};

export default function PlayStationTab({
  tiles, col, focused, busy, onFocus, onSelect, onLink, linkBusy, linkErr, media, onMedia, mediaCount, deep, card, onCard, openRef, installedIds, onToggleInstalled, userName, plus, signedIn, avatar, clock,
}: {
  tiles: PsTile[];
  col: number;
  focused: boolean;
  busy: boolean;
  onFocus: (i: number) => void;
  onSelect: (i: number) => void;
  onLink: (npsso: string) => void;
  linkBusy: boolean;
  linkErr: string | null;
  media: boolean;
  onMedia: (m: boolean) => void;
  mediaCount: number;
  /** true once focus drops to the card row — the console slides the page up. */
  deep: boolean;
  card: number;
  onCard: (i: number) => void;
  /** Lets the launcher's Ⓐ open the focused card — only this file knows the posts. */
  openRef: RefObject<((i: number) => void) | null>;
  installedIds: string[];
  onToggleInstalled: (tileId: string) => void;
  userName: string;
  plus: boolean;
  signedIn: boolean;
  avatar: string | null;
  clock: string;
}) {
  const sel = tiles[Math.min(col, tiles.length - 1)] ?? tiles[0];

  const [posts, setPosts] = useState<PsPost[]>([]);
  const [newsErr, setNewsErr] = useState<string | null>(null);
  const loadNews = useCallback(() => {
    fetch("/api/arcade/psnews", { cache: "no-store" }).then((r) => r.json())
      .then((d) => {
        if (d?.ok && d.posts?.length) { setPosts(d.posts); setNewsErr(null); }
        else setNewsErr(d?.error ?? "feed unreachable");
      })
      .catch((e) => setNewsErr(String(e?.message ?? e)));
  }, []);
  useEffect(loadNews, [loadNews]);
  usePoll(loadNews, REFRESH.news);

  const [npsso, setNpsso] = useState("");
  const linking = sel?.id === "link";

  const hero = posts[0] ?? null;
  const cards = posts.slice(1, 7);
  // The console fills the right side with the FOCUSED title's art; the news
  // image is only the fallback for tiles that have none (Remote Play, Store…).
  const heroArt = sel?.art ?? hero?.image ?? null;
  openRef.current = (i: number) => {
    const link = cards[i]?.link;
    if (link) window.open(link, "_blank", "noopener");
  };

  return (
    <div className="absolute inset-0 z-10 overflow-hidden">
      {/* PS5's blue gradient, brightest behind the hero art on the right */}
      <div className="pointer-events-none absolute inset-0" style={{
        background: "radial-gradient(90% 120% at 78% 34%, #1e5f9e 0%, #114a80 26%, #0b2f56 52%, #071c33 74%, #04101d 100%)",
      }} />
      {/* hero art — bleeds off the right edge like the console does */}
      {heroArt && (
        // Two masks, nested: the wrapper fades the top so art can't wash over
        // the header and tile rail, the image fades its left edge into the blue.
        // (One element can't composite two mask layers reliably in Chrome.)
        <div className="pointer-events-none absolute inset-y-0 right-0 overflow-hidden"
          style={{ width: "62%",
                   maskImage: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.5) 12%, #000 26%, #000 88%, transparent 100%)",
                   WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.5) 12%, #000 26%, #000 88%, transparent 100%)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={heroArt} src={heroArt} alt="" className="h-full w-full object-cover"
            style={{ maskImage: "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.5) 20%, #000 46%)",
                     WebkitMaskImage: "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.5) 20%, #000 46%)" }} />
        </div>
      )}

      {/* Everything above the backdrop rides this layer so DOWN can slide the
          whole screen up and bring the card row into view, like the console. */}
      <div className="absolute inset-0 transition-transform duration-300 ease-out"
        style={{ transform: deep ? "translateY(-22vmin)" : "none" }}>

      {/* ── header: Games | Media · avatar · clock ── */}
      <div className="absolute flex items-center" style={{ top: "3.4vmin", left: "16vmin", gap: "3.4vmin" }}>
        {([["Games", false], ["Media", true]] as const).map(([label, isMedia]) => (
          <button key={label} type="button" onClick={() => onMedia(isMedia)}
            disabled={isMedia && !mediaCount}
            style={{
              background: "none", border: "none", padding: 0,
              fontSize: "2.6vmin", fontWeight: media === isMedia ? 600 : 500,
              color: media === isMedia ? "#fff" : "rgba(255,255,255,0.5)",
              cursor: isMedia && !mediaCount ? "default" : "pointer",
            }}>{label}</button>
        ))}
      </div>
      <div className="absolute flex items-center" style={{ top: "3.9vmin", right: "4vmin", gap: "2.2vmin" }}>
        {/* PSN account — the online ID, not the Steam persona */}
        <span className="flex items-center" style={{ gap: "1vmin" }}>
          <span style={{ fontSize: "1.7vmin", fontWeight: 600, color: signedIn ? "#eef3f9" : "rgba(255,255,255,0.5)" }}>{userName}</span>
          {plus && (
            <span style={{ fontSize: "1.1vmin", fontWeight: 800, letterSpacing: "0.06em", padding: "0.25vmin 0.7vmin", borderRadius: "0.4vmin", background: "#f5b93b", color: "#1a1205" }}>PS+</span>
          )}
          <span className="relative block" style={{ width: "3.2vmin", height: "3.2vmin" }}>
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt={userName} title={userName}
                style={{ width: "3.2vmin", height: "3.2vmin", borderRadius: "999px", objectFit: "cover" }} />
            ) : (
              <span style={{ display: "block", width: "3.2vmin", height: "3.2vmin", borderRadius: "999px", background: "rgba(255,255,255,0.18)" }} />
            )}
            {signedIn && (
              <span className="absolute" style={{ right: "-0.1vmin", bottom: "-0.1vmin", width: "1vmin", height: "1vmin", borderRadius: "999px", background: "#3fd463", border: "0.2vmin solid #0d3557" }} />
            )}
          </span>
        </span>
        <span style={{ fontSize: "2.2vmin", fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>{clock}</span>
      </div>

      {/* ── tile rail: small squares, focused one grows into a labelled card.
             With a full library this runs past the right edge, so it slides to
             keep the focused tile in view. ── */}
      <div className="absolute overflow-hidden" style={{ top: "9vmin", left: "13vmin", right: 0, height: "20vmin" }}>
      <div className="flex transition-transform duration-300 ease-out"
        style={{ paddingTop: "1.5vmin", gap: "1.1vmin", alignItems: "flex-start",
                 transform: `translateX(${-Math.max(0, col - 8) * 8.5}vmin)` }}>
        {tiles.map((t, i) => {
          const big = i === col;
          const foc = focused && i === col;
          return (
            <button key={t.id} type="button"
              onMouseEnter={() => { if (i !== col) onFocus(i); }}
              onClick={() => (i === col ? onSelect(i) : onFocus(i))}
              className="relative flex-none transition-all duration-200 ease-out"
              style={{
                width: big ? "13vmin" : "7.4vmin",
                height: big ? "13vmin" : "7.4vmin",
                marginTop: big ? "-1.4vmin" : 0,
                borderRadius: big ? "1.4vmin" : "1vmin",
                background: big
                  ? "linear-gradient(160deg, #14273c, #060d17)"
                  : t.ready ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.05)",
                border: `${foc ? 2 : 1}px solid ${foc ? "#ffffff" : "rgba(255,255,255,0.14)"}`,
                boxShadow: big ? "0 1.2vmin 3.4vmin rgba(0,0,0,0.5)" : "none",
                opacity: t.ready ? 1 : 0.6,
                cursor: "pointer",
              }}>
              {t.art ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.art} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ borderRadius: "inherit" }} />
              ) : t.mark === "library" ? (
                <span className="absolute inset-0 grid place-items-center" style={{ color: "#e9eef5" }}>
                  <PsLibraryMark size={big ? 6.4 : 3.9} />
                </span>
              ) : (
                <span className="absolute inset-0 grid place-items-center" style={{ fontSize: big ? "5vmin" : "3vmin" }}>{t.glyph ?? "🎮"}</span>
              )}
              {big && (
                <span className="absolute whitespace-nowrap" style={{ left: 0, top: "13.8vmin", fontSize: "1.8vmin", color: "#e9eef5" }}>{t.name}</span>
              )}
            </button>
          );
        })}
      </div>
      </div>

      {/* ── selection line + launch, sitting where PS5 puts the tile label ── */}
      <div className="absolute" style={{ top: "28vmin", left: "13vmin", maxWidth: "48vmin" }}>
        <div style={{ fontSize: "1.5vmin", color: "rgba(255,255,255,0.8)", lineHeight: 1.5 }}>
          {sel?.sub}
        </div>
        {linking ? (
          // Paste-in link, so the token never has to travel through a chat app. It is
          // masked, and cleared from the page as soon as it's sent.
          <form style={{ marginTop: "1.4vmin" }}
            onSubmit={(e) => { e.preventDefault(); const t = npsso.trim(); if (t && !linkBusy) { setNpsso(""); onLink(t); } }}>
            <ol style={{ margin: 0, paddingLeft: "2.2vmin", listStyle: "decimal", fontSize: "1.45vmin", lineHeight: 1.6, color: "rgba(255,255,255,0.85)" }}>
              <li><a href="https://www.playstation.com/" target="_blank" rel="noreferrer" style={{ color: "#9cd0ff", textDecoration: "underline" }}>Sign in at playstation.com</a></li>
              <li><a href="https://ca.account.sony.com/api/v1/ssocookie" target="_blank" rel="noreferrer" style={{ color: "#9cd0ff", textDecoration: "underline" }}>Open Sony&apos;s token page</a> in the same browser</li>
              <li>Copy what it shows and paste it here. Treat it like a password.</li>
            </ol>
            <div className="flex items-center" style={{ gap: "1vmin", marginTop: "1.2vmin" }}>
              <input type="password" value={npsso} onChange={(e) => setNpsso(e.target.value)}
                aria-label="PlayStation sign-in token" placeholder="Paste your token" autoComplete="off" spellCheck={false}
                style={{
                  width: "30vmin", padding: "1.1vmin 1.4vmin", borderRadius: "0.6vmin",
                  background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.3)",
                  color: "#eef3f9", fontSize: "1.5vmin",
                }} />
              <button type="submit" disabled={linkBusy || !npsso.trim()} style={{
                padding: "1.1vmin 2.4vmin", borderRadius: "0.6vmin", border: "none",
                background: npsso.trim() ? "#f2f5f9" : "rgba(255,255,255,0.14)",
                color: npsso.trim() ? "#08111c" : "rgba(255,255,255,0.55)",
                fontSize: "1.5vmin", fontWeight: 700, lineHeight: 1,
                cursor: npsso.trim() ? "pointer" : "default",
              }}>{linkBusy ? "Checking…" : "Link"}</button>
            </div>
            {linkErr && <div role="alert" style={{ marginTop: "0.8vmin", fontSize: "1.4vmin", color: "#ffb4b4" }}>{linkErr}</div>}
          </form>
        ) : (
        <>
        {sel?.id.startsWith("psn:") && (
          <button type="button" onClick={() => onToggleInstalled(sel.id)}
            className="ax-i inline-flex items-center"
            style={{
              marginTop: "1.3vmin", gap: "0.6vmin", padding: "0.55vmin 1.2vmin", borderRadius: "999px",
              background: installedIds.includes(sel.id.replace(/^psn:/, "")) ? "rgba(63,212,99,0.13)" : "rgba(255,255,255,0.06)",
              border: `1px solid ${installedIds.includes(sel.id.replace(/^psn:/, "")) ? "rgba(63,212,99,0.4)" : "rgba(255,255,255,0.16)"}`,
              color: installedIds.includes(sel.id.replace(/^psn:/, "")) ? "#8ee0a6" : "rgba(255,255,255,0.6)",
              fontSize: "1.2vmin", cursor: "pointer", lineHeight: 1,
            }}>
            <span style={{ fontSize: "1.1vmin" }}>{installedIds.includes(sel.id.replace(/^psn:/, "")) ? "●" : "○"}</span>
            {installedIds.includes(sel.id.replace(/^psn:/, "")) ? "on your console" : "mark as downloaded"}
          </button>
        )}
        <button type="button" onClick={() => onSelect(col)} disabled={!sel?.ready}
          className="ax-i" style={{
            marginTop: "1.6vmin", padding: "1.1vmin 3.2vmin", borderRadius: "0.6vmin", border: "none",
            background: sel?.ready ? "#f2f5f9" : "rgba(255,255,255,0.14)",
            color: sel?.ready ? "#08111c" : "rgba(255,255,255,0.55)",
            fontSize: "1.6vmin", fontWeight: 700, lineHeight: 1,
            cursor: sel?.ready ? "pointer" : "default",
          }}>
          {busy ? "Opening…" : sel?.ready
            ? <PsPrompt b="cross" size={1.5}>{(sel?.action ?? "").replace(/^▶\s*/, "")}</PsPrompt>
            : sel?.action}
        </button>
        </>
        )}
      </div>

      {/* ── official news block ── */}
      {!linking && <div className="absolute" style={{ top: "40vmin", left: "13vmin", maxWidth: "50vmin" }}>
        {hero ? (
          <>
            <div style={{ fontSize: "1.6vmin", color: "rgba(255,255,255,0.82)" }}>
              Official news from PlayStation {hero.date ? `| ${when(hero.date)}` : ""}
            </div>
            <div style={{ fontSize: "4vmin", fontWeight: 400, marginTop: "1.4vmin", lineHeight: 1.15, letterSpacing: "-0.01em" }}>{hero.title}</div>
            <div style={{ fontSize: "1.75vmin", color: "rgba(255,255,255,0.8)", marginTop: "1.4vmin", lineHeight: 1.5 }}>
              {hero.excerpt.slice(0, 150)}{hero.excerpt.length > 150 ? "…" : ""}
            </div>
          </>
        ) : (
          <div style={{ fontSize: "1.6vmin", color: "rgba(255,255,255,0.6)" }}>
            {newsErr ? `PlayStation news unavailable — ${newsErr}` : "Loading PlayStation news…"}
          </div>
        )}
      </div>}

      </div>

      {/* ── bottom card row, running off the right edge like the console ── */}
      {cards.length > 0 && (
        <div className="absolute flex transition-transform duration-300 ease-out"
          style={{ bottom: "3vmin", left: "13vmin", right: 0, gap: "1.4vmin",
                   transform: deep ? "translateY(-9vmin)" : "none" }}>
          {cards.map((c, i) => (
            <a key={c.link} href={c.link} target="_blank" rel="noreferrer"
              onMouseEnter={() => deep && onCard(i)}
              className="ax-card relative flex-none overflow-hidden transition-all duration-200" style={{
                width: "26vmin", height: "15vmin", borderRadius: "0.8vmin",
                background: "rgba(255,255,255,0.06)",
                border: `${deep && i === card ? 2 : 1}px solid ${deep && i === card ? "#fff" : "rgba(255,255,255,0.10)"}`,
                boxShadow: deep && i === card ? "0 0 3vmin rgba(255,255,255,0.28)" : "none",
                transform: deep && i === card ? "scale(1.05)" : "none",
                textDecoration: "none", color: "inherit",
              }}>
              {c.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.image} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: 0.9 }} />
              )}
              <span className="absolute inset-x-0 bottom-0" style={{
                padding: "1.6vmin 1.2vmin 1vmin", fontSize: "1.4vmin", lineHeight: 1.3,
                background: "linear-gradient(to top, rgba(3,10,20,0.92), transparent)",
                display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
              }}>{c.title}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
