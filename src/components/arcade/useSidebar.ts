"use client";

// ATLAS ARCADE — whether the sidebar stays out or tucks away, remembered between visits.

import { useCallback, useState } from "react";

const KEY = "arcade.sidebar";

export function useSidebar() {
  const [tucked, setTucked] = useState(() => { try { return window.localStorage.getItem(KEY) === "tucked"; } catch { return false; } });
  /** The pointer is at the left edge, so a tucked sidebar shows over the page. */
  const [peek, setPeek] = useState(false);
  const toggle = useCallback(() => {
    setPeek(false);
    setTucked((t) => { try { window.localStorage.setItem(KEY, t ? "open" : "tucked"); } catch { /* applies until reload */ } return !t; });
  }, []);
  return { tucked, peek, setPeek, toggle };
}
