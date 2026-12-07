"use client";

// ATLAS ARCADE — PS5 Game Library.
//
// The whole PSN library as a grid, not just what's on the console. Titles the player
// has marked as downloaded read as ready; the rest are dimmed and labelled "not
// on console".
//
// DOWNLOADING: the PS App can push an install to the console, but that runs over
// undocumented persisted GraphQL — every endpoint I could reach returns 403/404.
// What does work is the title's Store page, which carries Sony's own "Download
// to your PS5" button. So Ⓐ opens that rather than pretending to queue a install.

export interface LibGame {
  id: string;
  name: string;
  art: string | null;
  platform: string;
  minutes: number | null;
  lastPlayed: string | null;
  conceptId: string | null;
  installed: boolean;
}

import PsGlyph, { PsPrompt } from "./PsGlyph";

const COLS = 6;

const played = (m: number | null) => (m ? `${Math.round(m / 60)} hrs` : "not played");
const since = (iso: string | null) => {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (!Number.isFinite(days)) return "";
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
};

export default function PsLibrary({
  open, games, focus, onFocus, onOpen, onClose,
}: {
  open: boolean;
  games: LibGame[];
  focus: number;
  onFocus: (i: number) => void;
  onOpen: (g: LibGame) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const sel = games[Math.min(focus, games.length - 1)];
  const rows = Math.ceil(games.length / COLS);
  const focusRow = Math.floor(focus / COLS);
  // Keep the focused row on screen without a scrollbar.
  const shift = Math.max(0, Math.min(rows - 3, focusRow - 1)) * 17;

  return (
    <div className="fixed inset-0 z-40" style={{
      background: "radial-gradient(90% 110% at 70% 10%, #12395f 0%, #0a1e35 45%, #050c16 100%)",
    }}>
      <div className="absolute flex items-center psl-head" style={{ top: "4vmin", left: "6vmin", gap: "1.8vmin" }}>
        {/* the four face shapes, the way Sony brands anything PlayStation */}
        <span className="flex items-center" style={{ gap: "0.5vmin" }}>
          {(["triangle", "circle", "cross", "square"] as const).map((b, i) => (
            <span key={b} className="psl-shape" style={{ animationDelay: `${i * 90}ms` }}>
              <PsGlyph b={b} size={2.3} />
            </span>
          ))}
        </span>
        <span style={{
          fontSize: "3.1vmin", fontWeight: 300, letterSpacing: "0.42vmin",
          textTransform: "uppercase", color: "#f2f6fb",
        }}>Library</span>
        <span style={{ fontSize: "1.45vmin", color: "rgba(255,255,255,0.45)", letterSpacing: "0.06em", marginLeft: "0.6vmin" }}>
          {games.length} titles · {games.filter((g) => g.installed).length} on your console
        </span>
      </div>

      <div className="absolute overflow-hidden" style={{ top: "10vmin", left: "6vmin", right: "6vmin", bottom: "13vmin" }}>
        <div className="grid transition-transform duration-300 ease-out"
          style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gap: "1.8vmin", transform: `translateY(${-shift}vmin)` }}>
          {games.map((g, i) => {
            const on = i === focus;
            return (
              <button key={g.id} type="button"
                onMouseEnter={() => onFocus(i)} onClick={() => onOpen(g)}
                className="psl-tile relative overflow-hidden text-left transition-all duration-150 ease-out"
                style={{
                  // styled-jsx strips animation-delay, so the stagger rides here
                  animationDelay: `${Math.min(i, 24) * 26}ms`,
                  aspectRatio: "1 / 1", borderRadius: "1.1vmin",
                  border: `${on ? 2 : 1}px solid ${on ? "#ffffff" : "rgba(255,255,255,0.12)"}`,
                  boxShadow: on ? "0 1.4vmin 4vmin rgba(0,0,0,0.6), 0 0 3vmin rgba(255,255,255,0.2)" : "none",
                  transform: on ? "scale(1.05)" : "none",
                  opacity: g.installed ? 1 : 0.55,
                  background: "rgba(255,255,255,0.05)", cursor: "pointer", zIndex: on ? 2 : 1,
                }}>
                {g.art && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={g.art} alt="" className="absolute inset-0 h-full w-full object-cover" />
                )}
                {!g.installed && (
                  <span className="absolute" style={{
                    right: "0.6vmin", top: "0.6vmin", padding: "0.2vmin 0.7vmin", borderRadius: "0.4vmin",
                    background: "rgba(4,10,20,0.85)", fontSize: "1vmin", color: "rgba(255,255,255,0.75)",
                  }}>not on console</span>
                )}
                <span className="absolute inset-x-0 bottom-0" style={{
                  padding: "2vmin 0.9vmin 0.7vmin", fontSize: "1.15vmin", lineHeight: 1.3,
                  background: "linear-gradient(to top, rgba(3,8,16,0.95), transparent)",
                }}>{g.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {sel && (
        <div className="absolute" style={{ bottom: "4vmin", left: "6vmin", right: "6vmin" }}>
          <div style={{ fontSize: "2.4vmin", fontWeight: 700 }}>{sel.name}</div>
          <div style={{ fontSize: "1.45vmin", color: "rgba(255,255,255,0.6)", marginTop: "0.6vmin" }}>
            {sel.platform} · {played(sel.minutes)}
            {sel.lastPlayed ? ` · last played ${since(sel.lastPlayed)}` : ""}
            {sel.installed ? " · installed" : " · not downloaded"}
          </div>
          <div style={{ fontSize: "1.3vmin", color: "rgba(255,255,255,0.4)", marginTop: "0.8vmin" }}>
            {sel.conceptId ? (
              <span className="inline-flex items-center" style={{ gap: "1.6vmin" }}>
                <PsPrompt b="cross">opens its Store page — Sony&apos;s “Download to your PS5” lives there</PsPrompt>
                <PsPrompt b="circle">back</PsPrompt>
              </span>
            ) : (
              <span className="inline-flex items-center" style={{ gap: "1.6vmin" }}>
                <span>no Store page for this title</span>
                <PsPrompt b="circle">back</PsPrompt>
              </span>
            )}
          </div>
        </div>
      )}

      <button type="button" onClick={onClose} className="absolute" style={{
        top: "4vmin", right: "6vmin", padding: "0.9vmin 2vmin", borderRadius: "999px",
        background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)",
        color: "#eef3f9", fontSize: "1.4vmin", cursor: "pointer",
      }}><PsPrompt b="circle">Close</PsPrompt></button>

      <style jsx>{`
        .psl-tile { animation: psl-rise 380ms cubic-bezier(.2,.7,.3,1) both; }
        @keyframes psl-rise {
          from { opacity: 0; transform: translateY(2.2vmin) scale(0.94); }
          to   { opacity: 1; transform: none; }
        }
        .psl-head { animation: psl-fade 500ms ease both; }
        .psl-shape { display: inline-block; animation: psl-pop 460ms cubic-bezier(.2,.8,.3,1) both; }
        @keyframes psl-pop {
          from { opacity: 0; transform: translateY(1vmin) rotate(-12deg) scale(0.7); }
          to   { opacity: 1; transform: none; }
        }
        @keyframes psl-fade { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
    </div>
  );
}
