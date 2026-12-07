"use client";

// ATLAS ARCADE root. Intro deleted — /arcade opens straight into the launcher.
// The ambient bed loops quietly; it auto-starts (SPA nav from the GAME button
// counts as a user gesture) and retries on the first interaction on cold loads.

import { useEffect, useRef, useState } from "react";
import ArcadeLauncher from "./ArcadeLauncher";
import { audioPrefs } from "@/lib/arcadeSfx";

export default function Arcade() {
  const [mounted, setMounted] = useState(false);
  const bedRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => { setMounted(true); }, []);
  // A site-wide favicon.ico outranks a page's own icon in some browsers, so while Arcade
  // is open that link points at Arcade's logo. It goes back when you leave.
  useEffect(() => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')].filter((l) => l.href.includes("/favicon.ico"));
    const before = links.map((l) => [l.href, l.type] as const);
    for (const l of links) { l.type = "image/png"; l.href = "/arcade/brand/icon-64.png"; }
    return () => links.forEach((l, i) => { [l.href, l.type] = before[i]; });
  }, []);
  useEffect(() => {
    if (!mounted) return;
    const bed = new Audio("/arcade/music/arcade-bg.mp3");
    bed.loop = true; bed.volume = 0.15; bed.preload = "auto"; bed.muted = !audioPrefs().music;
    bedRef.current = bed;
    // Play from the top the instant the first chunk decodes. The old random
    // drop-in seeked up to ~8 min into the file, and playback then stalled
    // until THAT byte range buffered — that was the on-load music delay.
    // Immediate music beats a varied starting bar.
    const start = () => { if (bed.paused) bed.play().catch(() => {}); };
    start();
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", start);
    return () => { bed.pause(); bedRef.current = null; window.removeEventListener("pointerdown", start); window.removeEventListener("keydown", start); };
  }, [mounted]);

  if (!mounted) return <div style={{ position: "fixed", inset: 0, background: "#06070e" }} />;
  return <ArcadeLauncher bedRef={bedRef} />;
}
