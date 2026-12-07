"use client";

// ATLAS ARCADE — PS5 quick bar.
//
// The PlayStation button drops this pill over whatever's on screen. Six slots,
// exactly the ones the player asked for: home, notifications, friends, controller
// battery, profile, power.
//
// Icons are inline strokes rather than emoji — emoji render as someone else's
// full-colour glyphs and never sit right next to a real avatar. These inherit
// currentColor so the focused slot brightens with the rest of the button.
//
// Badges only appear when the number behind them is real. The friend count is
// live PSN presence; the battery draws its actual level and is absent when no
// pad is paired — so "no controller" and "unknown level" look different rather
// than both drawing an empty cell.

export interface QuickSlot {
  id: string;
  label: string;
  icon: "home" | "bell" | "friends" | "pad" | "profile" | "power" | "health" | "music" | "sound" | "trophy" | "sidebar";
  badge?: string | null;
  live?: boolean;
  /** 0–100 draws a real battery; null draws the outline only. */
  battery?: number | null;
  art?: string | null;
  detail?: string;
  danger?: boolean;
  /** Dimmed: present but with nothing behind it. */
  inert?: boolean;
  /** A switch: draws a slash when off. */
  on?: boolean;
}

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Laid over an icon that is switched off. */
export function Slash() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="absolute inset-0 h-full w-full"><path d="M4 4l16 16" stroke="#ff8f8f" strokeWidth="2.4" strokeLinecap="round" /></svg>;
}

export function Icon({ name }: { name: QuickSlot["icon"] }) {
  const box = { width: "3vmin", height: "3vmin", display: "block" } as const;
  switch (name) {
    case "home":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M3 10.5 12 3l9 7.5" /><path {...S} d="M5.5 9.5V20h13V9.5" /></svg>;
    case "bell":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M18 15.5V10a6 6 0 1 0-12 0v5.5L4.5 18h15z" /><path {...S} d="M10 20.5a2 2 0 0 0 4 0" /></svg>;
    case "friends":
      return <svg viewBox="0 0 24 24" style={box}><circle {...S} cx="9" cy="8" r="3.2" /><path {...S} d="M3 19.5c0-3.2 2.7-5.3 6-5.3s6 2.1 6 5.3" /><path {...S} d="M16.2 6.2a3 3 0 0 1 0 5.6M18 14.6c2 .7 3.3 2.4 3.3 4.9" /></svg>;
    case "pad":
      // DualSense silhouette: grips out, touchpad centred
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M8.4 8h7.2c2 0 3.2 1.3 3.7 3.2l1.1 4.4c.5 2-.7 3.4-2.3 3.4-1.2 0-1.9-.7-2.6-1.7l-.8-1.2H9.3l-.8 1.2c-.7 1-1.4 1.7-2.6 1.7-1.6 0-2.8-1.4-2.3-3.4l1.1-4.4C5.2 9.3 6.4 8 8.4 8Z" /><path {...S} d="M9.6 8V6.4h4.8V8" /></svg>;
    case "profile":
      return <svg viewBox="0 0 24 24" style={box}><circle {...S} cx="12" cy="8.5" r="3.6" /><path {...S} d="M4.8 20.2c0-3.7 3.2-6.1 7.2-6.1s7.2 2.4 7.2 6.1" /></svg>;
    case "sidebar":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M4 5h16v14H4zM9.5 5v14" /></svg>;
    case "music":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M9 18V5.5L19 3.5V16" /><circle {...S} cx="6.5" cy="18" r="2.5" /><circle {...S} cx="16.5" cy="16" r="2.5" /></svg>;
    case "sound":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path {...S} d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></svg>;
    case "trophy":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3.5 3.5 0 0 0 3.7 4M16 6h3.500a3.5 3.5 0 0 1-3.7 4M12 13v4M8.500 20h7M10 17h4" /></svg>;
    case "health":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M3 12h4l2.5-6 4.5 12 2.5-6H21" /></svg>;
    case "power":
      return <svg viewBox="0 0 24 24" style={box}><path {...S} d="M12 3.5v8" /><path {...S} d="M7.3 6.6a7.2 7.2 0 1 0 9.4 0" /></svg>;
  }
}

/** Battery pill riding under the controller icon, drawn to the real level. */
function Battery({ pct }: { pct: number | null }) {
  const known = pct != null;
  const fill = known ? Math.max(0.06, Math.min(1, pct / 100)) : 0;
  const colour = !known ? "rgba(255,255,255,0.3)" : pct <= 15 ? "#ff6b6b" : pct <= 35 ? "#f5b93b" : "#3fd463";
  return (
    <span className="relative block" style={{
      width: "2.6vmin", height: "1.2vmin", borderRadius: "0.3vmin",
      border: "0.16vmin solid rgba(255,255,255,0.55)", padding: "0.18vmin",
    }}>
      <span style={{ display: "block", height: "100%", width: `${fill * 100}%`, background: colour, borderRadius: "0.14vmin" }} />
      <span className="absolute" style={{
        right: "-0.45vmin", top: "50%", transform: "translateY(-50%)",
        width: "0.22vmin", height: "0.5vmin", background: "rgba(255,255,255,0.55)", borderRadius: "0 0.1vmin 0.1vmin 0",
      }} />
    </span>
  );
}

export default function ControlCenter({
  open, slots, focus, onFocus, onPick,
}: {
  open: boolean;
  slots: QuickSlot[];
  focus: number;
  onFocus: (i: number) => void;
  onPick: (id: string) => void;
}) {
  if (!open) return null;
  const sel = slots[focus];

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0" style={{ background: "rgba(3,8,16,0.55)" }} />

      <div className="absolute left-1/2 flex items-center" style={{
        bottom: "7.5vmin", transform: "translateX(-50%)",
        gap: "0.4vmin", padding: "1.1vmin 1.6vmin", borderRadius: "2vmin",
        background: "linear-gradient(180deg, rgba(24,34,50,0.97), rgba(9,14,23,0.97))",
        border: "1px solid rgba(255,255,255,0.13)",
        boxShadow: "0 2.4vmin 7vmin rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.10)",
      }}>
        {slots.map((s, i) => {
          const on = i === focus;
          return (
            <button key={s.id} type="button"
              onMouseEnter={() => onFocus(i)} onClick={() => onPick(s.id)}
              title={s.label} aria-pressed={s.on}
              className="relative flex flex-col items-center justify-center transition-all duration-150 ease-out"
              style={{
                width: "8vmin", height: "8vmin", borderRadius: "1.4vmin", gap: "0.5vmin",
                background: on ? "rgba(255,255,255,0.14)" : "transparent",
                border: `1px solid ${on ? "rgba(255,255,255,0.42)" : "transparent"}`,
                boxShadow: on ? "0 0 2.6vmin rgba(255,255,255,0.14)" : "none",
                transform: on ? "translateY(-0.5vmin)" : "none",
                color: s.danger ? (on ? "#ff8f8f" : "rgba(255,150,150,0.75)")
                     : s.inert ? "rgba(255,255,255,0.34)"
                     : on ? "#ffffff" : "rgba(255,255,255,0.66)",
                cursor: "pointer",
              }}>
              {s.art ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.art} alt="" style={{
                  width: "3.4vmin", height: "3.4vmin", borderRadius: "999px", objectFit: "cover",
                  border: on ? "0.2vmin solid rgba(255,255,255,0.85)" : "0.2vmin solid rgba(255,255,255,0.25)",
                }} />
              ) : (
                <span className="relative block"><Icon name={s.icon} />{s.on === false && <Slash />}</span>
              )}

              {s.icon === "pad" && <Battery pct={s.battery ?? null} />}

              {s.live && s.icon !== "pad" && (
                <span className="absolute" style={{
                  right: "1.5vmin", bottom: "1.5vmin", width: "0.85vmin", height: "0.85vmin",
                  borderRadius: "999px", background: "#3fd463", border: "0.16vmin solid #0b1220",
                }} />
              )}
              {s.badge && (
                <span className="absolute" style={{
                  right: "0.7vmin", top: "0.8vmin", minWidth: "1.7vmin", padding: "0 0.4vmin",
                  borderRadius: "999px", background: "#f2f5f9", color: "#0a101a",
                  fontSize: "1.1vmin", fontWeight: 800, lineHeight: "1.7vmin", textAlign: "center",
                }}>{s.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {sel && (
        <div className="absolute left-1/2 text-center" style={{ bottom: "3.6vmin", transform: "translateX(-50%)", width: "64vmin" }}>
          <div style={{ fontSize: "1.8vmin", fontWeight: 600, letterSpacing: "0.01em" }}>{sel.label}</div>
          {sel.detail && (
            <div style={{ fontSize: "1.32vmin", color: "rgba(255,255,255,0.5)", marginTop: "0.5vmin" }}>{sel.detail}</div>
          )}
        </div>
      )}
    </div>
  );
}
