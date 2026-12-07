"use client";

// ATLAS ARCADE — system health. What works, what doesn't, how to fix it.
// The launcher owns the pad and keyboard, so this exposes move/select through
// `apiRef` instead of listening itself.

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { HealthItem } from "@/app/api/arcade/health/route";

export interface HealthApi { move: (d: 1 | -1) => void; scroll: (d: 1 | -1) => void; select: () => void }

const TONE = {
  ok: { label: "Ready", color: "#4ade80" },
  warn: { label: "Check", color: "#fbbf24" },
  bad: { label: "Not working", color: "#f87171" },
} as const;

export default function HealthView({ apiRef, onClose, onUnlinked }: {
  apiRef: RefObject<HealthApi | null>;
  onClose: () => void;
  onUnlinked: () => void;
}) {
  const [items, setItems] = useState<HealthItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [focus, setFocus] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const check = useCallback(() => {
    setBusy(true); setErr(null); setConfirm(false);
    fetch("/api/arcade/health", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (d?.ok) setItems(d.items); else setErr(d?.error || "The check didn't finish."); })
      .catch(() => setErr("Arcade's server didn't answer."))
      .finally(() => setBusy(false));
  }, []);
  useEffect(check, [check]);

  const unlink = () => {
    if (!confirm) { setConfirm(true); return; }
    setBusy(true); setConfirm(false);
    fetch("/api/arcade/psn", { method: "DELETE" }).then((r) => r.json())
      .then((d) => { if (!d?.ok) { setErr(d?.error || "PSN couldn't be unlinked."); setBusy(false); return; } onUnlinked(); check(); })
      .catch(() => { setErr("PSN couldn't be unlinked."); setBusy(false); });
  };

  const linked = !!items?.find((i) => i.id === "psn")?.linked;
  const buttons = [
    { id: "check", label: busy ? "Checking…" : "Check again", run: () => { if (!busy) check(); } },
    ...(linked ? [{ id: "unlink", label: confirm ? "Press again to unlink PSN" : "Unlink PSN", run: () => { if (!busy) unlink(); } }] : []),
    { id: "close", label: "Close", run: onClose },
  ];
  const at = Math.min(focus, buttons.length - 1);

  useEffect(() => {
    apiRef.current = {
      move: (d) => { setConfirm(false); setFocus(Math.max(0, Math.min(buttons.length - 1, at + d))); },
      scroll: (d) => listRef.current?.scrollBy({ top: d * 120, behavior: "smooth" }),
      select: () => buttons[at]?.run(),
    };
    return () => { apiRef.current = null; };
  });

  const problems = items?.filter((i) => i.status !== "ok").length ?? 0;
  return (
    <div role="dialog" aria-modal="true" aria-label="Arcade health" data-native-scroll className="fixed inset-0 z-40 flex flex-col"
      style={{ background: "rgba(10,10,11,0.97)", padding: "6vmin 12vmin 4vmin" }}>
      <div style={{ fontSize: "4vmin", fontWeight: 800 }}>Arcade health</div>
      <div role="status" style={{ marginTop: "0.6vmin", fontSize: "1.8vmin", color: err ? "#fca5a5" : "#a1a1aa" }}>
        {err ?? (!items ? "Checking your consoles and accounts…" : problems ? `${problems} of ${items.length} need attention` : "Everything is ready")}
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto" style={{ margin: "2.4vmin 0", minHeight: 0 }}>
        {items?.map((i) => (
          <div key={i.id} className="flex" style={{ gap: "2vmin", padding: "1.4vmin 0", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <div className="flex-none" style={{ width: "15vmin", fontSize: "1.6vmin", fontWeight: 700, color: TONE[i.status].color }}>{TONE[i.status].label}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "1.9vmin", fontWeight: 700 }}>{i.name}</div>
              <div style={{ marginTop: "0.3vmin", fontSize: "1.6vmin", color: "#d4d4d8", overflowWrap: "anywhere" }}>{i.detail}</div>
              {i.fix && <div style={{ marginTop: "0.3vmin", fontSize: "1.6vmin", color: "#a1a1aa", overflowWrap: "anywhere" }}>To fix: {i.fix}</div>}
            </div>
          </div>
        ))}
      </div>

      <div className="flex" style={{ gap: "1.4vmin" }}>
        {buttons.map((b, n) => (
          <button key={b.id} type="button" onClick={() => { setFocus(n); b.run(); }}
            style={{
              padding: "1.2vmin 2.6vmin", borderRadius: "1vmin", fontSize: "1.7vmin", fontWeight: 700, cursor: "pointer",
              background: n === at ? "#fafafa" : "rgba(255,255,255,0.08)", color: n === at ? "#0a0a0b" : "#fafafa",
              border: "1px solid rgba(255,255,255,0.16)",
            }}>{b.label}</button>
        ))}
      </div>
    </div>
  );
}
