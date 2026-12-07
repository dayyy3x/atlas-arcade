"use client";

// ATLAS ARCADE — Steam profile, laid out the way Steam actually lays it out,
// but in the arcade's dark-glass skin: animated profile background, avatar with
// its real frame, a big Level dial and badge showcase on the right, a counts
// sidebar, and Recent Activity as ROWS (not tiles).
//
// Everything shown is real: local Steam account/avatar, the keyless community
// XML, the profile-page scrape (level / frame / animated bg / badge), the
// installed library, and the real friends list.

import { useEffect, useState } from "react";
import { Tell, TellStyles, type Game, type Friend, type Live } from "./HomeTab";

const PANEL = "rgba(255,255,255,0.045)";
const PANEL_HI = "rgba(255,255,255,0.075)";
const LINE = "rgba(255,255,255,0.09)";
const T1 = "#f4f4f5";
const T2 = "#a1a1aa";
const T3 = "#71717a";

export type FullProfile = {
  ok: boolean; persona?: string; accountName?: string; steamId?: string;
  avatar?: string | null; onlineState?: string | null; stateMessage?: string | null;
  privacyState?: string | null; memberSince?: string | null; location?: string | null;
  realname?: string | null; summary?: string | null; vacBanned?: boolean;
  tradeBanState?: string | null; limited?: boolean; hoursPlayed2Wk?: number | null;
  profileUrl?: string;
  level?: number | null; avatarFrame?: string | null;
  bgWebm?: string | null; bgMp4?: string | null; bgPoster?: string | null;
  badgeName?: string | null; badgeXp?: string | null; badgeIcon?: string | null;
};

const fallback = (seed: string) => {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) & 0xffff;
  return `linear-gradient(150deg, hsl(220 6% ${16 + (h % 12)}%), hsl(220 8% ${5 + (h % 6)}%))`;
};
const img = (url: string, seed: string) => ({
  backgroundImage: `url("${url}"), ${fallback(seed)}`,
  backgroundSize: "cover", backgroundPosition: "center",
});
function playedOn(epoch: number): string {
  if (!epoch) return "never played";
  const d = new Date(epoch * 1000);
  return `last played on ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

export default function ProfileView({ profile, lib, friends, fresh, onRetry, onClose, onLaunch }: {
  profile: FullProfile | null; lib: Game[]; friends: Friend[];
  fresh?: Live | null; onRetry?: () => void;
  onClose: () => void; onLaunch: (g: Game) => void;
}) {
  // The profile route is `mixed`: persona / account / avatar / SteamID come off
  // disk and are always current. Only the scraped cosmetics — level, badge,
  // frame, animated background — can be last-known-good, so the tell is scoped
  // to those and never dims the identity block.
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const cosmeticsStale = !!fresh?.stale;
  useEffect(() => {
    if (!cosmeticsStale) return;
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [cosmeticsStale]);
  const retry = async () => { if (!onRetry || busy) return; setBusy(true); await onRetry(); setBusy(false); };

  const totalGb = Math.round(lib.reduce((s, g) => s + g.sizeGb, 0));
  const online = (profile?.onlineState ?? "").toLowerCase() === "online";
  const onlineFriends = friends.filter((f) => f.state !== "offline");

  return (
    <div className="absolute inset-0 z-40 overflow-hidden" style={{ background: "#08080a", color: T1 }}>
      <TellStyles />
      {/* real animated Steam profile background */}
      {(profile?.bgWebm || profile?.bgMp4) && (
        <>
          <video autoPlay muted loop playsInline poster={profile?.bgPoster ?? undefined}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", zIndex: 0 }}>
            {profile?.bgWebm && <source src={profile.bgWebm} type="video/webm" />}
            {profile?.bgMp4 && <source src={profile.bgMp4} type="video/mp4" />}
          </video>
          <div style={{ position: "absolute", inset: 0, zIndex: 1, background: "linear-gradient(180deg, rgba(8,8,10,0.55) 0%, rgba(8,8,10,0.86) 45%, rgba(8,8,10,0.96) 100%)" }} />
        </>
      )}

      <div className="relative flex h-full flex-col" style={{ zIndex: 2, padding: "3vmin 4vmin 3vmin" }}>
        {/* ── header: avatar + name (left) · level + badge (right), like Steam ── */}
        <div className="flex flex-none items-start" style={{ gap: "2vmin" }}>
          <div className="relative flex-none">
            <div style={{ width: "11vmin", height: "11vmin", borderRadius: "1vmin", ...(profile?.avatar ? img(profile.avatar, "me") : { background: fallback("me") }) }} />
            {profile?.avatarFrame && (
              <img src={profile.avatarFrame} alt="" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: "15.4vmin", height: "15.4vmin", pointerEvents: "none" }} />
            )}
          </div>

          <div className="min-w-0 flex-1" style={{ paddingTop: "0.6vmin" }}>
            <div className="truncate font-bold" style={{ fontSize: "3.6vmin", lineHeight: 1.05 }}>{profile?.persona ?? "…"}</div>
            <div style={{ fontSize: "1.25vmin", color: online ? "#d4d4d8" : T3, marginTop: "0.5vmin" }}>
              {profile?.stateMessage ?? "—"}{profile?.location ? ` · ${profile.location}` : ""}
            </div>
            <div style={{ fontSize: "1.1vmin", color: T3, marginTop: "0.4vmin" }}>
              @{profile?.accountName ?? "—"}{profile?.memberSince ? ` · member since ${profile.memberSince}` : ""}
            </div>
            {profile?.summary ? (
              <div style={{ fontSize: "1.15vmin", color: T2, marginTop: "0.9vmin", maxWidth: "60vmin" }}>{profile.summary}</div>
            ) : null}
          </div>

          {/* Steam-style level dial + badge showcase — the scraped half, so this
              is the block that can be serving last-known-good. The tell sits
              OUTSIDE the dimmed wrapper; a child can't out-opacity its parent. */}
          <div className="relative flex flex-none items-start" style={{ gap: "1.6vmin" }}>
            {cosmeticsStale && (
              <div style={{ position: "absolute", right: 0, top: "-2.2vmin", zIndex: 3 }}>
                <Tell f={fresh} now={now} onRetry={retry} busy={busy} />
              </div>
            )}
            <div className="flex items-start" style={{ gap: "1.6vmin", opacity: cosmeticsStale ? 0.62 : 1, transition: "opacity .45s ease" }}>
            {profile?.level != null && (
              <div className="flex flex-col items-center" style={{ gap: "0.6vmin" }}>
                <span style={{ fontSize: "1.05vmin", color: T3, letterSpacing: "0.1em", textTransform: "uppercase" }}>Level</span>
                <div className="grid place-items-center font-bold"
                  style={{ width: "6vmin", height: "6vmin", borderRadius: "999px", fontSize: "2.4vmin",
                           border: "0.35vmin solid rgba(255,255,255,0.75)", background: "rgba(255,255,255,0.06)" }}>
                  {profile.level}
                </div>
              </div>
            )}
            {profile?.badgeName && (
              <div className="flex items-center" style={{ gap: "1vmin", padding: "1vmin 1.3vmin", borderRadius: "1.2vmin", background: PANEL, border: `1px solid ${LINE}`, maxWidth: "26vmin" }}>
                {profile.badgeIcon && <img src={profile.badgeIcon} alt="" style={{ width: "4vmin", height: "4vmin", flex: "none" }} />}
                <div className="min-w-0">
                  <div className="truncate font-semibold" style={{ fontSize: "1.2vmin" }}>{profile.badgeName}</div>
                  <div style={{ fontSize: "1.05vmin", color: T3, marginTop: "0.25vmin" }}>{profile.badgeXp ?? ""}</div>
                </div>
              </div>
            )}
            </div>
            {/* controls stay full-strength — never dim something clickable */}
            <div className="flex flex-col" style={{ gap: "0.7vmin" }}>
              <button type="button" onClick={onClose} className="ax-i rounded-full font-bold"
                style={{ padding: "0.8vmin 2vmin", fontSize: "1.25vmin", lineHeight: 1, background: "#fafafa", color: "#0b0b0d" }}>
                Ⓑ Back
              </button>
              {profile?.profileUrl && (
                <a href={profile.profileUrl} target="_blank" rel="noreferrer" className="ax-i rounded-full text-center"
                  style={{ padding: "0.65vmin 1.4vmin", fontSize: "1vmin", lineHeight: 1, background: PANEL_HI, border: `1px solid ${LINE}`, color: T2, textDecoration: "none" }}>
                  Open on Steam ↗
                </a>
              )}
            </div>
          </div>
        </div>

        {/* ── body: recent activity (left) · counts sidebar (right) ── */}
        <div className="flex min-h-0 flex-1" style={{ gap: "2.4vmin", marginTop: "2.4vmin" }}>
          {/* main column */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex-none" style={{ fontSize: "1.5vmin", color: T2, letterSpacing: "0.06em", paddingBottom: "0.9vmin", borderBottom: `1px solid ${LINE}` }}>
              Recent Activity
            </div>
            <div className="min-h-0 flex-1" style={{
              marginTop: "1.2vmin", overflow: "hidden",
              maskImage: "linear-gradient(to bottom, #000 88%, transparent 100%)",
              WebkitMaskImage: "linear-gradient(to bottom, #000 88%, transparent 100%)",
            }}>
              <div className="flex flex-col" style={{ gap: "1vmin" }}>
                {lib.slice(0, 7).map((g) => (
                  <button key={g.appid} type="button" onClick={() => onLaunch(g)}
                    className="ax-row flex items-center text-left"
                    style={{ gap: "1.3vmin", padding: "0.9vmin", borderRadius: "1vmin", background: PANEL, border: `1px solid ${LINE}` }}>
                    <div className="flex-none" style={{ width: "12vmin", height: "4.5vmin", borderRadius: "0.6vmin", ...img(g.header, g.name) }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold" style={{ fontSize: "1.35vmin" }}>{g.name}</div>
                      <div className="truncate" style={{ fontSize: "1.05vmin", color: T3, marginTop: "0.3vmin" }}>{playedOn(g.lastPlayed)}</div>
                    </div>
                    <div className="flex-none text-right" style={{ fontSize: "1.05vmin", color: T2 }}>{g.sizeGb} GB<div style={{ color: T3, fontSize: "0.95vmin", marginTop: "0.2vmin" }}>on disk</div></div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* sidebar — Steam's counts column */}
          <div className="flex w-[30vmin] flex-none flex-col" style={{ gap: "1.2vmin" }}>
            <div style={{ fontSize: "1.35vmin", color: online ? "#d4d4d8" : T3, paddingBottom: "0.9vmin", borderBottom: `1px solid ${LINE}` }}>
              {online ? "Currently Online" : (profile?.stateMessage ?? "Offline")}
            </div>

            <div className="flex flex-col" style={{ gap: "0.55vmin" }}>
              {([
                ["Games installed", String(lib.length)],
                ["On disk", `${totalGb.toLocaleString()} GB`],
                ["Friends", String(friends.length)],
                ["Friends online", String(onlineFriends.length)],
                ["Hours (2 wks)", profile?.hoursPlayed2Wk != null ? String(profile.hoursPlayed2Wk) : "—"],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between"
                  style={{ padding: "0.75vmin 1vmin", borderRadius: "0.9vmin", background: PANEL }}>
                  <span style={{ fontSize: "1.15vmin", color: T2 }}>{k}</span>
                  <span className="font-bold" style={{ fontSize: "1.5vmin" }}>{v}</span>
                </div>
              ))}
            </div>

            <div className="min-h-0 flex-1" style={{ marginTop: "0.4vmin" }}>
              <div style={{ fontSize: "1.05vmin", color: T3, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "0.8vmin" }}>
                Friends {onlineFriends.length}/{friends.length}
              </div>
              <div className="flex flex-wrap" style={{ gap: "0.6vmin", overflow: "hidden",
                maskImage: "linear-gradient(to bottom, #000 80%, transparent 100%)",
                WebkitMaskImage: "linear-gradient(to bottom, #000 80%, transparent 100%)" }}>
                {friends.slice(0, 21).map((f) => (
                  <a key={f.steamId} href={f.profileUrl} target="_blank" rel="noreferrer" title={`${f.name} · ${f.status}`}
                    className="ax-i flex-none" style={{ opacity: f.state === "offline" ? 0.4 : 1 }}>
                    <div style={{ width: "3.4vmin", height: "3.4vmin", borderRadius: "0.6vmin", ...(f.avatar ? img(f.avatar, f.name) : { background: fallback(f.name) }) }} />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
