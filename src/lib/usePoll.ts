"use client";

// ATLAS ARCADE — keep panels fresh without burning the machine.
//
// Everything here was one-shot on mount: open the arcade, and the numbers you
// saw were frozen until a reload. Presence, download alerts and news all move
// on their own, so they have to be re-read.
//
// Two rules keep this cheap:
//   1. Nothing polls while the tab is hidden — a backgrounded arcade costs zero.
//   2. A hidden→visible flip refetches immediately, so coming back to the tab
//      never shows a stale number while it waits out the interval.
// The API routes cache server-side, so most of these polls cost a memory read
// rather than a round trip to Steam or Sony.

import { useEffect, useRef } from "react";

export function usePoll(fn: () => void, ms: number, enabled = true) {
  const saved = useRef(fn);
  saved.current = fn;

  useEffect(() => {
    if (!enabled || ms <= 0) return;
    let id = 0;

    const run = () => { if (!document.hidden) saved.current(); };
    const start = () => { window.clearInterval(id); id = window.setInterval(run, ms); };

    const onVis = () => {
      if (document.hidden) { window.clearInterval(id); id = 0; return; }
      saved.current();   // catch up the moment the tab comes back
      start();
    };

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [ms, enabled]);
}

/** How often each feed is worth re-reading, in ms. */
export const REFRESH = {
  presence: 60_000,      // who's online — the fastest-moving thing on screen
  alerts: 90_000,        // Steam downloads / updates queued
  library: 5 * 60_000,   // installs and uninstalls
  psnGames: 10 * 60_000, // PSN play history barely moves
  profile: 10 * 60_000,  // level, badge, avatar
  apps: 5 * 60_000,      // Remote Play installed / removed
  news: 30 * 60_000,     // both news feeds are cached 30m server-side anyway
  store: 30 * 60_000,    // store feed is SWR-cached 30m server-side
} as const;
