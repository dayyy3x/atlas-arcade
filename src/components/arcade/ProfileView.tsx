"use client";

// ATLAS ARCADE — the player's Steam profile, laid out to Steam's own measurements:
// a 952-wide page, 652 for the main column and 288 for the side one. Sizes are
// written in Steam's pixels and scaled by --u, so it matches at 1080p and stays the
// same size on a bigger screen.
//
// The look, badges, artwork and friends come from the public profile page. Recent
// activity comes from Steam's files on this PC, because Steam hides it from the page.

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Tell, TellStyles, type Game, type Live } from "./HomeTab";
import type { ProfileBadge, ProfileFriend, ProfileShowcase, RecentGame } from "@/lib/steamProfile";

export interface ProfileApi { scroll: (d: number) => void }

export type FullProfile = {
  ok: boolean; persona?: string; accountName?: string; steamId?: string;
  avatar?: string | null; avatarFull?: string | null; onlineState?: string | null; stateMessage?: string | null;
  realname?: string | null; summary?: string | null; hoursPlayed2Wk?: number | null;
  profileUrl?: string;
  level?: number | null; avatarFrame?: string | null;
  bgWebm?: string | null; bgMp4?: string | null; bgPoster?: string | null;
  badgeName?: string | null; badgeXp?: string | null; badgeIcon?: string | null;
  status?: string | null; badges?: ProfileBadge[]; counts?: Record<string, number>;
  topFriends?: ProfileFriend[]; artwork?: ProfileShowcase[]; recent?: RecentGame[];
};

const u = (n: number) => `calc(${n} * var(--u))`;
const GREY = "#9b9b9b", BLUE = "#57cbde", GREEN = "#90ba3c", DIM = "#898989";
const TONE = { online: BLUE, "in-game": GREEN, offline: DIM } as const;
// Steam's ring color changes every ten levels, then repeats every hundred.
const RING = ["#9b9b9b", "#c02942", "#d95b43", "#fecc23", "#467a3c", "#4e8ddb", "#7652c9", "#c252c9", "#8d4a63", "#997c52"];
// Steam's typeface (Motiva Sans) is licensed to Steam, so this uses it only if it's installed.
const FONT = "'Motiva Sans', 'Segoe UI', Arial, sans-serif";
const PANEL: CSSProperties = { background: "rgba(0,0,0,0.3)", backdropFilter: "blur(20px)", borderRadius: u(3) };

// Steam's own sidebar order. Links without a total stay in the list, as they do on Steam.
const LINKS: [label: string, path: string][] = [
  ["Games", "/games/?tab=all"], ["Inventory", "/inventory/"], ["Screenshots", "/screenshots/"], ["Videos", "/videos/"],
  ["Workshop Items", "/myworkshopfiles/"], ["Reviews", "/recommended/"], ["Guides", "/myworkshopfiles/?section=guides"], ["Artwork", "/images/"],
];

function Level({ n, size = 32 }: { n: number; size?: number }) {
  return (
    <span className="inline-grid flex-none place-items-center" style={{ width: u(size), height: u(size), borderRadius: "999px", border: `${u(2)} solid ${RING[Math.floor(n / 10) % 10]}`, fontSize: u(size / 2), lineHeight: 1, color: "#e5e5e5", fontWeight: 400 }}>{n}</span>
  );
}
function Count({ label, n, href }: { label: string; n?: number; href: string }) {
  return (
    <a className="sp-link" href={href} target="_blank" rel="noreferrer">
      <span style={{ fontSize: u(14) }}>{label}</span>
      {/* Always there, so a link without a total sits on the same line as the rest. */}
      <span style={{ marginLeft: u(8), fontSize: u(26), fontWeight: 200, color: GREY }}>{n === undefined ? " " : n.toLocaleString()}</span>
    </a>
  );
}
const hours = (h: number) => h.toLocaleString(undefined, { maximumFractionDigits: 1 });
const day = (t: number) => {
  const d = new Date(t * 1000);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};

function Activity({ g, installed, onPlay, onHide }: { g: RecentGame; installed: boolean; onPlay: () => void; onHide: () => void }) {
  const a = g.achievements;
  return (
    <div className="sp-game relative" style={{ padding: `${u(8)} ${u(10)} ${u(a ? 18 : 8)}`, background: "rgba(0,0,0,0.45)", borderRadius: u(3) }}>
      <div className="flex" style={{ gap: u(8) }}>
        <a href={`https://steamcommunity.com/app/${g.appid}`} target="_blank" rel="noreferrer" aria-label={`${g.name} on Steam`} className="flex-none"
          style={{ width: u(184), height: u(69), background: `#1b2838 center / cover url("https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/header.jpg")` }} />
        <div className="flex-1" style={{ minWidth: 0, paddingTop: u(10), fontSize: u(14), color: "#fff" }}>
          {g.name}
          <div className="sp-tools flex" style={{ marginTop: u(8), gap: u(8) }}>
            {installed && <button type="button" className="sp-btn" onClick={onPlay}>Play</button>}
            <button type="button" className="sp-btn" onClick={onHide}>Hide here</button>
          </div>
        </div>
        <div className="flex-none text-right" style={{ paddingTop: u(30), fontSize: u(13), lineHeight: u(19), color: "#969696" }}>
          {hours(g.hours)} hrs on record<br />last played on {day(g.lastPlayed)}
        </div>
      </div>
      {a && (
        <div className="flex items-center" style={{ marginTop: u(20) }}>
          <svg viewBox="0 0 24 36" aria-hidden="true" className="flex-none" style={{ width: u(24), height: u(36), margin: `0 ${u(14)} 0 ${u(10)}`, color: "#6d6d6d" }}>
            <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="4" /><path d="M6 24h5v10l-2.5-2-2.5 2zM13 24h5v10l-2.5-2-2.5 2z" fill="currentColor" />
          </svg>
          <div className="flex-none" style={{ width: u(310) }}>
            <div className="flex justify-between" style={{ fontSize: u(13), lineHeight: u(16), fontWeight: 500, color: "#e5e5e5" }}>
              <span>{a.done} / {a.total} Achievements</span>
              {!!a.rare && <span style={{ color: "#d4a72c" }}>{a.rare} Rare</span>}
            </div>
            <div role="progressbar" aria-label={`${g.name} achievements`} aria-valuemin={0} aria-valuemax={a.total} aria-valuenow={a.done} style={{ marginTop: u(9), height: u(10), padding: u(1), borderRadius: u(3), border: `${u(1)} solid rgba(255,255,255,0.09)` }}>
              <div style={{ width: `${(a.done / a.total) * 100}%`, height: "100%", borderRadius: u(2), background: "linear-gradient(to bottom, #2d73a8, #1c4f78)" }} />
            </div>
          </div>
          <div className="flex" style={{ marginLeft: u(12), gap: u(8) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {a.icons.slice(0, a.done > 5 ? 5 : 6).map((i, n) => <img key={n} src={i.img} alt={i.name} title={i.name} style={{ width: u(32), height: u(32) }} />)}
            {a.done > 5 && <span className="grid place-items-center" style={{ width: u(32), height: u(32), background: "#222326", fontSize: u(13), color: "#e5e5e5" }}>+{a.done - 5}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProfileView({ apiRef, profile, lib, fresh, hidden, onHide, onRetry, onClose, onLaunch }: {
  apiRef: RefObject<ProfileApi | null>;
  profile: FullProfile | null;
  lib: Game[];
  fresh?: Live | null;
  /** Games the player keeps off this page, as "steam:<id>". */
  hidden: string[];
  onHide: (key: string, on: boolean) => void;
  onRetry?: () => void;
  onClose: () => void;
  onLaunch: (g: Game) => void;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    apiRef.current = { scroll: (d) => box.current?.scrollBy({ top: d * 160, behavior: "smooth" }) };
    return () => { apiRef.current = null; };
  }, [apiRef]);
  const [busy, setBusy] = useState(false);
  const retry = async () => { if (!onRetry || busy) return; setBusy(true); await onRetry(); setBusy(false); };

  const p = profile;
  const base = p?.profileUrl ?? "https://steamcommunity.com/my";
  const all = p?.recent ?? [], gone = all.filter((g) => hidden.includes(`steam:${g.appid}`));
  const recent = all.filter((g) => !gone.includes(g)).slice(0, 3);
  const twoWeeks = all.filter((g) => !gone.includes(g)).reduce((s, g) => s + g.minutes2wk, 0) / 60;
  const status = p?.status ?? (p?.onlineState ? `Currently ${p.onlineState === "in-game" ? "In-Game" : p.onlineState === "online" ? "Online" : "Offline"}` : "Steam isn't answering");
  const tone = /in-game/i.test(status) ? GREEN : /online/i.test(status) ? BLUE : DIM;

  return (
    <div role="dialog" aria-modal="true" aria-label="Steam profile" className="sp absolute inset-0 z-40 overflow-hidden"
      style={{ ["--u" as string]: "max(1px, calc(100vw / 1920))", background: "#000", color: "#e5e5e5", fontFamily: FONT, fontWeight: 400 }}>
      <TellStyles />
      <style>{`
        .sp a { color: inherit; text-decoration: none; }
        .sp a:focus-visible, .sp button:focus-visible { outline: 2px solid ${BLUE}; outline-offset: 2px; }
        .sp-link { display: flex; align-items: baseline; height: ${u(39)}; }
        .sp-link:hover span, .sp-name:hover { color: ${BLUE} !important; }
        .sp-btn { display: inline-block; padding: 0 ${u(10)}; border-radius: ${u(2)}; font-size: ${u(13)}; line-height: ${u(24)}; color: #d3d3d3; background: rgba(60,64,72,0.75); cursor: pointer; }
        .sp-btn:hover { color: #fff; background: #4b5666; }
        .sp-tools { opacity: 0; transition: opacity .15s ease; }
        .sp-game:hover .sp-tools, .sp-game:focus-within .sp-tools { opacity: 1; }
        @media (hover: none) { .sp-tools { opacity: 1; } }
        .sp-friend:hover { background: rgba(117,204,255,0.18); }
        .sp-scroll { scrollbar-width: thin; scrollbar-color: #4b5666 transparent; }
      `}</style>

      {(p?.bgWebm || p?.bgMp4) && (
        <video autoPlay muted loop playsInline poster={p.bgPoster ?? undefined} className="absolute inset-0 h-full w-full" style={{ objectFit: "cover", objectPosition: "center top" }}>
          {p.bgWebm && <source src={p.bgWebm} type="video/webm" />}
          {p.bgMp4 && <source src={p.bgMp4} type="video/mp4" />}
        </video>
      )}

      <div ref={box} className="sp-scroll absolute inset-0 overflow-y-auto">
        <div className="relative" style={{ width: u(952), margin: "0 auto", paddingBottom: u(60) }}>
          {/* ── header ── */}
          <div className="flex items-start" style={{ height: u(236), paddingTop: u(32) }}>
            <div className="relative flex-none" style={{ width: u(166), height: u(166), marginLeft: u(13) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {(p?.avatarFull || p?.avatar) && <img src={p.avatarFull || p.avatar || ""} alt="" className="absolute" style={{ left: u(2), top: u(2), width: u(162), height: u(162) }} />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p?.avatarFrame && <img src={p.avatarFrame} alt="" className="pointer-events-none absolute" style={{ left: "50%", top: "50%", width: "122%", height: "122%", maxWidth: "none", transform: "translate(-50%, -50%)" }} />}
            </div>
            <div className="flex-1" style={{ minWidth: 0, marginLeft: u(37) }}>
              <a className="sp-name" href={base} target="_blank" rel="noreferrer" title="Open on Steam" style={{ fontSize: u(24), lineHeight: u(40), fontWeight: 200, color: "#fff" }}>
                {p?.persona ?? "…"} <span style={{ fontSize: u(11), verticalAlign: "middle" }}>▾</span>
              </a>
              {p?.realname && <div style={{ fontSize: u(13), color: "#c4c4c4" }}>{p.realname}</div>}
              {p?.summary && !/^no information given\.?$/i.test(p.summary) && <div style={{ marginTop: u(12), maxHeight: u(76), overflow: "hidden", fontSize: u(13), lineHeight: u(18), color: "#c4c4c4" }}>{p.summary.replace(/<[^>]*>/g, " ")}</div>}
            </div>
            <div className="flex-none" style={{ width: u(288) }}>
              {p?.level != null && (
                <a href={`${base}/badges`} target="_blank" rel="noreferrer" className="flex items-center" style={{ height: u(40), gap: u(8), fontSize: u(24), fontWeight: 200, color: "#fff" }}>Level <Level n={p.level} /></a>
              )}
              {p?.badgeName && (
                <a href={`${base}/badges`} target="_blank" rel="noreferrer" className="flex items-center" style={{ height: u(70), marginTop: u(11), padding: `0 ${u(8)}`, gap: u(8), background: "rgba(0,0,0,0.2)", fontSize: u(12), lineHeight: u(17) }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.badgeIcon && <img src={p.badgeIcon} alt="" style={{ width: u(54), height: u(54) }} />}
                  <span><span style={{ color: "#fff" }}>{p.badgeName}</span><br />{p.badgeXp}</span>
                </a>
              )}
              <div className="flex items-center" style={{ marginTop: u(12), gap: u(10) }}>
                <a className="sp-btn" href={`${base}/edit/info`} target="_blank" rel="noreferrer" style={{ fontSize: u(14), lineHeight: u(32), background: "rgba(10,12,16,0.75)" }}>Edit Profile</a>
                {fresh?.stale && <Tell f={fresh} now={fresh.at} onRetry={retry} busy={busy} />}
              </div>
            </div>
          </div>

          <div className="flex items-start" style={{ gap: u(12) }}>
            {/* ── main column ── */}
            <div className="flex-none" style={{ width: u(652) }}>
              {p?.artwork?.map((a) => (
                <div key={a.url + a.img} style={{ ...PANEL, marginBottom: u(12), padding: `${u(15)} ${u(10)} ${u(11)}` }}>
                  <a href={a.url} target="_blank" rel="noreferrer" className="grid place-items-center" style={{ border: `${u(1)} solid #000` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.img} alt={a.caption || "Featured artwork"} style={{ display: "block", maxWidth: "100%", height: "auto" }}
                      // Its own size, scaled like the rest of the page.
                      onLoad={(e) => { e.currentTarget.style.width = u(Math.min(630, e.currentTarget.naturalWidth)); }} />
                  </a>
                  <div style={{ marginTop: u(6), minHeight: u(16), fontSize: u(13), color: "#969696" }}>{a.caption}</div>
                </div>
              ))}

              <div style={{ ...PANEL, padding: `${u(10)} ${u(10)} ${u(12)}` }}>
                <div className="flex items-baseline justify-between" style={{ fontSize: u(16), lineHeight: u(22), color: "#fff" }}>
                  <span>Recent Activity</span><span>{hours(Math.round(twoWeeks * 10) / 10)} hours past 2 weeks</span>
                </div>
                <div className="flex flex-col" style={{ marginTop: u(36), gap: u(21) }}>
                  {!recent.length && <div style={{ fontSize: u(14), color: GREY }}>{p ? "No recent games found in Steam's files on this PC." : "Reading Steam…"}</div>}
                  {recent.map((g) => {
                    const mine = lib.find((x) => x.appid === g.appid);
                    return <Activity key={g.appid} g={g} installed={!!mine} onPlay={() => { if (mine) onLaunch(mine); }} onHide={() => onHide(`steam:${g.appid}`, true)} />;
                  })}
                </div>
                <div className="flex items-center" style={{ marginTop: u(16), gap: u(16), fontSize: u(13), color: GREY }}>
                  {gone.length > 0 && <button type="button" className="sp-btn" onClick={() => gone.forEach((g) => onHide(`steam:${g.appid}`, false))}>Show {gone.length} hidden {gone.length === 1 ? "game" : "games"}</button>}
                  <a href={`${base}/games/?tab=recent`} target="_blank" rel="noreferrer" style={{ marginLeft: "auto" }}>View All Recently Played</a>
                </div>
              </div>
            </div>

            {/* ── side column ── */}
            <div className="flex-none" style={{ ...PANEL, width: u(288), padding: u(10) }}>
              <div style={{ fontSize: u(20), lineHeight: u(30), fontWeight: 200, color: tone }}>{status}</div>

              {!!p?.badges?.length && (
                <div style={{ marginTop: u(30) }}>
                  <Count label="Badges" n={p.counts?.Badges} href={`${base}/badges/`} />
                  <div className="flex" style={{ gap: u(16), height: u(62), marginTop: u(2) }}>
                    {p.badges.slice(0, 4).map((b) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <a key={b.url + b.img} href={b.url} target="_blank" rel="noreferrer" title={b.title}><img src={b.img} alt={b.title} style={{ width: u(54), height: u(54) }} /></a>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginTop: u(32) }}>
                {LINKS.map(([label, path]) => <Count key={label} label={label} n={p?.counts?.[label]} href={`${base}${path}`} />)}
              </div>

              {!!p?.topFriends?.length && (
                <div style={{ marginTop: u(36) }}>
                  <Count label="Friends" n={p.counts?.Friends} href={`${base}/friends/`} />
                  {p.topFriends.map((f) => (
                    <a key={f.url + f.name} href={f.url} target="_blank" rel="noreferrer" className="sp-friend flex items-center" style={{ height: u(44), marginBottom: u(4), padding: `0 ${u(4)}`, gap: u(7), fontSize: u(11), lineHeight: u(13), color: TONE[f.state] }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.avatar} alt="" className="flex-none" style={{ width: u(36), height: u(36), border: `${u(2)} solid ${TONE[f.state]}` }} />
                      <span className="flex-1 truncate">{f.name}<br />{f.status}</span>
                      {f.level != null && <Level n={f.level} />}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <button type="button" onClick={onClose} className="sp-btn absolute" style={{ left: u(124), top: u(24), fontSize: u(15), lineHeight: u(36), padding: `0 ${u(16)}`, background: "rgba(20,22,28,0.9)" }}>Ⓑ Back</button>
    </div>
  );
}
