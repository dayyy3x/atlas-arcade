"use client";

// ATLAS ARCADE — STORE. One featured deal, with short lists around it: top deals,
// what's in each store's lists, browsing by platform, and new releases. Any list
// opens as a full grid. Everything shown comes from the live feed (/api/arcade/store);
// nothing here is written by hand except the headings.
//
// The launcher owns the pad and keyboard and drives this through `apiRef`.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import GameBackdrop from "./GameBackdrop";
import { Tell, TellStyles, type Live } from "./HomeTab";
import type { Platform, StoreItem, StoreRow } from "@/lib/arcadeStore";

export interface StoreTabApi {
  /** false = there is nothing further left, so the sidebar takes over. */
  move: (dx: number, dy: number) => boolean;
  select: () => void;
  /** true = something was closed, stay in the Store. */
  back: () => boolean;
  /** L1/R1: jump between sections. */
  section: (dir: 1 | -1) => void;
  search: () => void;
}

const GOLD = "#f5c542", GREEN = "#8ee0a6", T2 = "#c8cbd4", LINE = "rgba(255,255,255,0.16)";
// Condensed display face for headings. Bahnschrift ships with Windows, so nothing is downloaded.
const DISPLAY: CSSProperties = { fontFamily: "'Barlow Condensed', Bahnschrift, 'Arial Narrow', sans-serif", fontStretch: "75%", textTransform: "uppercase", lineHeight: 1 };
const NAME: Record<Platform, string> = { steam: "Steam", playstation: "PlayStation", xbox: "Xbox" };
const TINT: Record<Platform, string> = { steam: "#66c0f4", playstation: "#7ea3ff", xbox: "#7bd66a" };
const PLATFORMS: Platform[] = ["steam", "playstation", "xbox"];
// Shared sizes, so matching parts of different panels line up.
const THUMB_W = "8.4vmin", TILE_H = "10vmin";
const ROTATE_MS = 7000, IDLE_MS = 3000, COLS = 5;

type Filter = "all" | "deals" | "new" | "installed" | "wishlist";
const FILTERS: { id: Filter; label: string; empty: string }[] = [
  { id: "all", label: "All games", empty: "The stores haven't answered yet." },
  { id: "deals", label: "Deals", empty: "No deals in this list right now." },
  { id: "new", label: "New releases", empty: "No new releases in this list right now." },
  { id: "installed", label: "Installed", empty: "None of the games shown today are installed here." },
  { id: "wishlist", label: "Wishlist", empty: "Your wishlist is empty. Open a game and choose Add to wishlist." },
];
interface View {
  title: string;
  /** One list from the feed, by key. */
  row?: string;
  platform?: Platform;
  filter: Filter;
}
type Zone = "art" | "hero" | "deals" | "moving" | "platforms" | "fresh" | "bar" | "grid";

const uniq = (items: StoreItem[]) => { const seen = new Set<string>(); return items.filter((i) => (seen.has(i.id) ? false : seen.add(i.id))); };
const isNew = (key: string) => key === "steam-new" || key === "psn-latest";
/** Steam keeps wide art for most games; the card art sits underneath for the rest. */
const wide = (i: StoreItem) => `${i.platform === "steam" ? `url("https://cdn.cloudflare.steamstatic.com/steam/apps/${i.id.slice(6)}/library_hero.jpg"), ` : ""}url("${i.art}")`;

function Price({ it, size = 1.5 }: { it: StoreItem; size?: number }) {
  if (it.badge) return <span style={{ fontSize: `${size}vmin`, fontWeight: 700, color: it.badge === "Coming Soon" ? T2 : GREEN }}>{it.badge}</span>;
  if (!it.price) return <span style={{ fontSize: `${size}vmin`, color: T2 }}>See price in store</span>;
  return (
    <span className="inline-flex items-baseline" style={{ gap: "0.7vmin", fontSize: `${size}vmin` }}>
      {it.origPrice && <s style={{ fontSize: "0.82em", color: T2 }}>{it.origPrice}</s>}
      <b style={{ color: it.discount ? GREEN : "#fff" }}>{it.price}</b>
    </span>
  );
}

function StoreStyles() {
  return (
    <style>{`
      .st { --ring: ${GOLD}; }
      .st button { cursor: pointer; text-align: left; }
      .st-panel { background: rgba(12,14,19,.62); border: 1px solid ${LINE}; border-radius: 1.6vmin; }
      .st-head { display: flex; flex: none; align-items: center; justify-content: space-between; height: 2.9vmin; margin-bottom: 1.2vmin; }
      .st-list { display: flex; flex-direction: column; justify-content: space-between; overflow-x: hidden; padding: 2vmin 2vmin 1.2vmin; scrollbar-width: none; }
      /* Rows and text links reach past the panel's padding by exactly their own, so the highlight
         has room but their contents still sit on the same edges as the heading. */
      .st-row { display: flex; flex: none; align-items: center; gap: 1.4vmin; width: calc(100% + 2vmin + 4px); margin: 0 calc(-1vmin - 2px); padding: 0.6vmin 1vmin; border-radius: 1vmin; border: 2px solid transparent; transition: background .18s ease, border-color .18s ease; }
      .st-tile { border: 2px solid ${LINE}; border-radius: 1.2vmin; transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease; }
      .st-row:hover { background: rgba(255,255,255,.07); }
      .st-tile:hover { transform: translateY(-2px); border-color: var(--ring); }
      .st [data-f="1"], .st button:focus-visible { outline: none; border-color: #fff; box-shadow: 0 0 0 2px var(--ring), 0 0 2vmin -0.3vmin var(--ring); }
      .st-row[data-f="1"] { background: rgba(255,255,255,.1); }
      .st-btn { display: inline-flex; align-items: center; padding: 1.2vmin 2.6vmin; border-radius: 999px; border: 2px solid transparent; font-size: 1.7vmin; font-weight: 700; line-height: 1; transition: transform .16s ease, box-shadow .16s ease; }
      .st-btn:hover { transform: translateY(-2px); }
      .st button:active { transform: translateY(2px); box-shadow: inset 0 0.3vmin 0.8vmin rgba(0,0,0,.45); }
      .st-main { background: #fafafa; color: #0b0b0d; }
      .st-line { border-color: ${GOLD}; color: ${GOLD}; background: rgba(10,10,12,.55); }
      .st-link { margin: -1vmin calc(-1.2vmin - 2px) -1vmin 0; padding: 0.6vmin 1.2vmin; border: 2px solid transparent; border-radius: 999px; font-size: 1.4vmin; color: ${T2}; }
      .st-link:hover { color: #fff; }
      .st-hero > .st-art { transition: transform .22s ease; }
      .st-hero:hover > .st-art { transform: scale(1.015); }
      .st-scroll { overflow-y: auto; scrollbar-width: thin; scrollbar-color: #4a4f5c transparent; }
      @media (prefers-reduced-motion: reduce) { .st *, .st button:hover, .st button:active { transition: none !important; transform: none !important; animation: none !important; } }
    `}</style>
  );
}

export default function StoreTab({
  apiRef, rows, clock, fresh, focused, paused, isInstalled, onOpen,
  wishlist, onWish,
}: {
  apiRef: RefObject<StoreTabApi | null>;
  rows: StoreRow[];
  clock: string;
  fresh?: Live | null;
  /** The highlight is in the Store, not on the sidebar. */
  focused: boolean;
  /** Something is open over the Store. */
  paused: boolean;
  isInstalled: (id: string) => boolean;
  onOpen: (it: StoreItem) => void;
  wishlist: StoreItem[];
  onWish: (it: StoreItem, on: boolean) => void;
}) {
  const all = useMemo(() => uniq(rows.flatMap((r) => r.items)), [rows]);
  const deals = useMemo(() => all.filter((i) => i.discount).sort((a, b) => (b.discount ?? 0) - (a.discount ?? 0)), [all]);
  const featured = useMemo(() => (deals.length ? deals : all).slice(0, 8), [deals, all]);
  // New releases, taking turns between stores so neither fills the list.
  const news = useMemo(() => {
    const lists = rows.filter((r) => isNew(r.key)).map((r) => r.items);
    return uniq(Array.from({ length: 18 }, (_, n) => lists.map((l) => l[n]).filter(Boolean)).flat());
  }, [rows]);
  const moving = ([["xbox-gp", "Xbox Game Pass"], ["steam-top", "Top sellers on Steam"], ["steam-soon", "Coming soon on Steam"]] as const)
    .flatMap(([key, label]) => { const r = rows.find((x) => x.key === key); return r ? [{ key, label, n: r.items.length, art: r.items[0].art }] : []; });

  const [spot, setSpot] = useState(0);
  const hero = featured[spot % Math.max(1, featured.length)];
  const topDeals = deals.filter((d) => d.id !== hero?.id).slice(0, 4);
  const freshRow = news.slice(0, 5);
  const [view, setView] = useState<View | null>(null);
  const [at, setAt] = useState<{ zone: Zone; i: number }>({ zone: "hero", i: 0 });
  const cameFrom = useRef(at);
  const [query, setQuery] = useState("");
  const searchBox = useRef<HTMLInputElement | null>(null);
  const [found, setFound] = useState<{ q: string; items: StoreItem[]; failed: boolean } | null>(null);
  const q = query.trim();
  // Past the lists on this page, Steam can be searched in full.
  useEffect(() => {
    if (q.length < 2) return;
    const stop = new AbortController();
    const t = window.setTimeout(() => {
      fetch(`/api/arcade/store/search?q=${encodeURIComponent(q)}`, { cache: "no-store", signal: stop.signal }).then((r) => r.json())
        .then((d) => setFound({ q, items: d?.items ?? [], failed: !d?.ok }))
        .catch((e) => { if (e?.name !== "AbortError") setFound({ q, items: [], failed: true }); });
    }, 350);
    return () => { window.clearTimeout(t); stop.abort(); };
  }, [q]);

  // ── the featured game's own description ──
  const [about, setAbout] = useState<Record<string, string>>({});
  const heroId = hero?.id;
  useEffect(() => {
    if (!heroId || about[heroId] !== undefined) return;
    let live = true;
    fetch(`/api/arcade/store/detail?id=${encodeURIComponent(heroId)}`).then((r) => r.json())
      .then((d) => { if (live) setAbout((a) => ({ ...a, [heroId]: d?.detail?.description ?? "" })); })
      .catch(() => { /* the card reads fine without it */ });
    return () => { live = false; };
  }, [heroId, about]);

  // ── rotation: only while nobody is using the Store ──
  const touched = useRef(0), turned = useRef(0), over = useRef(false);
  const touch = useCallback(() => { touched.current = Date.now(); }, []);
  const turn = useCallback((d: number) => { turned.current = Date.now(); setSpot((s) => (s + d + featured.length) % Math.max(1, featured.length)); }, [featured.length]);
  const still = paused || !!view || !!q || featured.length < 2;
  useEffect(() => {
    if (still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    turned.current = Date.now();
    const t = window.setInterval(() => {
      const now = Date.now();
      if (over.current || !document.hasFocus() || now - touched.current < IDLE_MS || now - turned.current < ROTATE_MS) return;
      if (document.activeElement === searchBox.current) return;
      turn(1);
    }, 500);
    return () => window.clearInterval(t);
  }, [still, turn]);

  // ── the full grid behind any list ──
  const listed = useMemo(() => {
    if (!view && !q) return [];
    const filter = view?.filter ?? "all";
    let items = view?.row ? rows.find((r) => r.key === view.row)?.items ?? [] : all;
    if (filter === "deals") items = deals;
    if (filter === "new") items = news;
    if (filter === "installed") items = all.filter((i) => isInstalled(i.id));
    // Saved games carry no price, so use today's listing when there is one.
    if (filter === "wishlist") items = wishlist.map((w) => all.find((i) => i.id === w.id) ?? w);
    if (view?.platform) items = items.filter((i) => i.platform === view.platform);
    if (q) {
      const words = q.toLowerCase().split(/\s+/);
      items = items.filter((i) => { const hay = `${i.name} ${NAME[i.platform]}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
      if (filter === "all" && !view?.row && (!view?.platform || view.platform === "steam") && found?.q === q) items = uniq([...items, ...found.items]);
    }
    return items;
  }, [view, q, rows, all, deals, news, isInstalled, found, wishlist]);
  const browsing = !!view || !!q;

  const open = (v: View) => { touch(); if (!browsing) cameFrom.current = at; setView(v); setAt({ zone: "grid", i: 0 }); };
  const leave = () => {
    setQuery(""); searchBox.current?.blur();
    setView(null); setAt(cameFrom.current); touch();
  };

  const wished = (id: string) => wishlist.some((w) => w.id === id);
  // Every control by section, in focus order, so mouse, keyboard and pad run the same thing.
  const acts: Record<Zone, (() => void)[]> = {
    art: hero ? [() => onOpen(hero)] : [],
    hero: hero ? [
      () => onOpen(hero),
      () => onWish(hero, !wished(hero.id)),
    ] : [],
    deals: [...topDeals.map((d) => () => onOpen(d)), () => open({ title: "Deals", filter: "deals" })],
    moving: moving.map((m) => () => open({ title: m.label, row: m.key, filter: "all" })),
    platforms: PLATFORMS.map((p) => () => open({ title: NAME[p], platform: p, filter: "all" })),
    fresh: [...freshRow.map((d) => () => onOpen(d)), () => open({ title: "New releases", filter: "new" })],
    bar: [
      leave,
      ...FILTERS.map((f) => () => setView({ title: f.label, platform: view?.platform, filter: f.id })),
      ...PLATFORMS.map((p) => () => {
        const filter = view?.filter ?? "all", on = view?.platform === p;
        setView({ title: on || filter !== "all" ? FILTERS.find((f) => f.id === filter)!.label : NAME[p], filter, platform: on ? undefined : p });
      }),
    ],
    grid: listed.map((d) => () => onOpen(d)),
  };
  const last = (z: Zone) => Math.max(0, acts[z].length - 1);
  const zone: Zone = browsing ? (at.zone === "bar" ? "bar" : "grid") : at.zone === "bar" || at.zone === "grid" ? "hero" : at.zone;
  const i = Math.min(at.i, last(zone));
  const F = (z: Zone, n: number) => (focused && zone === z && i === n ? "1" : "0");
  const go = (z: Zone, n = 0) => setAt({ zone: z, i: Math.max(0, Math.min(last(z), n)) });
  const run = (z: Zone, n: number) => () => { touch(); setAt({ zone: z, i: n }); acts[z][n]?.(); };

  const shell = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (focused) shell.current?.querySelector('[data-f="1"]')?.scrollIntoView({ block: "nearest" }); }, [focused, zone, i]);

  useEffect(() => {
    apiRef.current = {
      move: (dx, dy) => {
        touch();
        switch (zone) {
          case "bar":
            if (dy > 0) go("grid");
            else if (dx < 0 && i === 0) return false;
            else if (dx) go("bar", i + dx);
            else searchBox.current?.focus();
            return true;
          case "grid":
            if (dy < 0 && i < COLS) go("bar");
            else if (dx < 0 && i % COLS === 0) return false;
            else go("grid", i + dx + dy * COLS);
            return true;
          // On the picture, left and right change the featured game.
          case "art":
            if (dx) turn(dx);
            else if (dy > 0) go("hero");
            else searchBox.current?.focus();
            return true;
          case "hero":
            if (dy < 0) go("art");
            else if (dy > 0) go("fresh");
            else if (dx < 0 && i === 0) return false;
            else if (dx > 0 && i === last("hero")) go("deals");
            else go("hero", i + dx);
            return true;
          case "deals":
            if (dx < 0) go("hero", last("hero"));
            else if (dy > 0 && i === last("deals")) go(moving.length ? "moving" : "platforms");
            else if (dy) go("deals", i + dy);
            return true;
          case "moving":
            if (dx < 0) go("hero", last("hero"));
            else if (dy < 0 && i === 0) go("deals", last("deals"));
            else if (dy > 0 && i === last("moving")) go("platforms");
            else if (dy) go("moving", i + dy);
            return true;
          case "platforms":
            if (dy < 0) go(moving.length ? "moving" : "deals", 99);
            else if (dx < 0 && i === 0) go("fresh", freshRow.length - 1);
            else if (dx) go("platforms", i + dx);
            return true;
          case "fresh":
            // "See all" sits above the last tile, so up reaches it from there.
            if (dy < 0) { if (i === freshRow.length - 1) go("fresh", freshRow.length); else go("hero"); }
            else if (dy > 0) { if (i === freshRow.length) go("fresh", freshRow.length - 1); }
            else if (i === freshRow.length) go(dx > 0 ? "platforms" : "fresh", dx > 0 ? 0 : freshRow.length - 1);
            else if (dx < 0 && i === 0) return false;
            else if (dx > 0 && i === freshRow.length - 1) go("platforms");
            else if (dx) go("fresh", i + dx);
            return true;
        }
      },
      select: () => { touch(); acts[zone][i]?.(); },
      back: () => { if (!browsing) return false; leave(); return true; },
      section: (d) => {
        touch();
        const order: Zone[] = browsing ? ["bar", "grid"] : ["hero", "deals", "moving", "fresh", "platforms"];
        const n = order.indexOf(zone === "art" ? "hero" : zone);
        go(order[(n + d + order.length) % order.length]);
      },
      search: () => { touch(); searchBox.current?.focus(); },
    };
    return () => { apiRef.current = null; };
  });

  const page = { left: "max(var(--rail), 1vmin)", color: "#f4f5f7", gap: "1.8vmin", padding: "2.6vmin 2.8vmin 2.6vmin 1.6vmin" } as const;
  // The highlighted game sets the colors, or the featured one when none is highlighted.
  const lit = focused ? { deals: topDeals, fresh: freshRow, grid: listed }[zone as string]?.[i] : undefined;
  const tint = (lit ?? (browsing ? listed[0] : undefined) ?? hero)?.art ?? "";
  if (!rows.length) {
    return (
      <div className="absolute bottom-0 right-0 top-0 z-10 grid place-items-center" style={{ ...page, fontSize: "1.9vmin", color: T2, background: "#0b0c10" }}>
        {fresh ? "The stores didn't answer. Arcade will keep trying." : "Loading the stores…"}
      </div>
    );
  }

  const head = (title: string) => <span style={{ ...DISPLAY, fontSize: "2.9vmin", fontWeight: 600 }}>{title}</span>;
  const clamp: CSSProperties = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" };
  return (
    <div ref={shell} data-native-scroll className="st absolute bottom-0 right-0 top-0 z-10 flex flex-col" style={page} onPointerMove={touch} onKeyDown={touch}>
      <GameBackdrop art={tint} />
      <StoreStyles />
      <TellStyles />

      <div className="flex flex-none items-center" style={{ gap: "2vmin" }}>
        <div>
          <div style={{ fontSize: "1.4vmin", fontWeight: 700, color: GOLD }}>Steam, PlayStation and Xbox</div>
          <div style={{ ...DISPLAY, fontSize: "5.4vmin", fontWeight: 700, marginTop: "0.5vmin" }}>Store</div>
        </div>
        <div className="flex items-center" style={{ gap: "1.8vmin", marginLeft: "auto" }}>
          <Tell f={fresh} now={fresh?.at ?? 0} />
          <input ref={searchBox} type="search" value={query} aria-label="Search the stores" placeholder="Search the stores" spellCheck={false}
            onFocus={() => { if (!browsing) cameFrom.current = at; }}
            onChange={(e) => { touch(); setQuery(e.target.value); setAt({ zone: "grid", i: 0 }); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); searchBox.current?.blur(); if (browsing) setAt({ zone: "grid", i: 0 }); }
              else if (e.key === "Escape") { e.preventDefault(); if (query) setQuery(""); searchBox.current?.blur(); }
            }}
            style={{ width: "34vmin", padding: "1.1vmin 1.8vmin", borderRadius: "999px", fontSize: "1.6vmin", color: "#fff", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.3)" }} />
          <span style={{ fontSize: "1.8vmin", color: T2, fontVariantNumeric: "tabular-nums" }}>{clock}</span>
        </div>
      </div>

      {browsing ? (
        <>
          <div className="flex flex-none flex-wrap items-center" style={{ gap: "1vmin" }}>
            <button type="button" className="st-btn" data-f={F("bar", 0)} onClick={run("bar", 0)} style={{ background: "rgba(255,255,255,0.1)" }}>‹ Store front</button>
            {FILTERS.map((f, n) => {
              const on = (view?.filter ?? "all") === f.id && !view?.row;
              return <button key={f.id} type="button" className="st-btn" aria-pressed={on} data-f={F("bar", 1 + n)} onClick={run("bar", 1 + n)} style={{ background: on ? "#3a3014" : "rgba(255,255,255,0.06)", color: on ? GOLD : "#fff" }}>{f.label}</button>;
            })}
            {PLATFORMS.map((p, n) => {
              const on = view?.platform === p, k = 1 + FILTERS.length + n;
              return <button key={p} type="button" className="st-btn" aria-pressed={on} data-f={F("bar", k)} onClick={run("bar", k)} style={{ background: on ? TINT[p] : "rgba(255,255,255,0.06)", color: on ? "#0b0b0d" : TINT[p] }}>{NAME[p]}</button>;
            })}
          </div>
          <div className="flex flex-none items-baseline" style={{ gap: "1.4vmin" }}>
            {head(q ? `Results for ${q}` : view!.title)}
            <span role="status" style={{ fontSize: "1.6vmin", color: T2 }}>{listed.length} {listed.length === 1 ? "game" : "games"}</span>
            {q && found?.q === q && found.failed && <span role="alert" style={{ fontSize: "1.6vmin", color: GOLD }}>Steam search didn&apos;t answer, so these are only from today&apos;s lists.</span>}
          </div>
          <div className="st-scroll flex-1" style={{ minHeight: 0, padding: "0.5vmin" }}>
            {!listed.length && (
              <div style={{ fontSize: "1.9vmin", color: T2, padding: "3vmin 0" }}>
                {q ? (q.length >= 2 && found?.q !== q ? "Searching…" : `Nothing matches "${q}". Try a shorter name or All games.`)
                  : view?.platform && !all.some((x) => x.platform === view.platform) ? `${NAME[view.platform]} isn't answering right now.`
                    : FILTERS.find((f) => f.id === view?.filter)?.empty}
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gap: "1.6vmin" }}>
              {listed.map((d, n) => (
                <button key={d.id} type="button" className="st-tile overflow-hidden" data-f={F("grid", n)} onClick={run("grid", n)} style={{ ["--ring" as string]: TINT[d.platform], background: "#171a22" }}>
                  <span className="relative block" style={{ aspectRatio: "16 / 9", background: `#262a34 center / cover url("${d.art}")` }}>
                    {!!d.discount && <b className="absolute" style={{ top: "0.8vmin", right: "0.8vmin", padding: "0.4vmin 0.9vmin", borderRadius: "0.7vmin", fontSize: "1.4vmin", background: GREEN, color: "#0b0b0d" }}>{d.discount}% off</b>}
                  </span>
                  <span className="block" style={{ padding: "1vmin 1.2vmin 1.3vmin" }}>
                    <b className="block" style={{ fontSize: "1.6vmin", lineHeight: 1.3, minHeight: "2.6em", ...clamp }}>{d.name}</b>
                    <span className="flex items-baseline justify-between" style={{ marginTop: "0.6vmin", gap: "1vmin" }}>
                      {isInstalled(d.id) ? <b style={{ fontSize: "1.5vmin", color: GREEN }}>Installed</b> : <Price it={d} />}
                      <span style={{ fontSize: "1.35vmin", color: TINT[d.platform] }}>{NAME[d.platform]}</span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : hero && (
        // One grid for the whole page, so the lower panels share the columns above them.
        <div className="flex-1" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 48vmin", gridTemplateRows: "minmax(0, 1fr) auto", gap: "1.8vmin", minHeight: 0 }}>
            {/* featured deal */}
            <section aria-label="Featured" className="st-hero st-panel relative overflow-hidden" data-f={F("art", 0)}
              onMouseEnter={() => { over.current = true; }} onMouseLeave={() => { over.current = false; touch(); }} style={{ minWidth: 0 }}>
              <div key={hero.id} className="st-art absolute inset-0 cursor-pointer" onClick={run("art", 0)} style={{ backgroundImage: wide(hero), backgroundSize: "cover", backgroundPosition: "center 18%" }} />
              <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(to top, rgba(6,7,10,0.96) 8%, rgba(6,7,10,0.72) 42%, rgba(6,7,10,0.05) 78%)" }} />
              <div className="absolute" style={{ left: "3vmin", right: "3vmin", bottom: "3vmin" }}>
                <span style={{ display: "inline-block", padding: "0.7vmin 1.4vmin", borderRadius: "999px", fontSize: "1.4vmin", fontWeight: 700, background: GOLD, color: "#0b0b0d" }}>{hero.discount ? "Featured deal" : "Featured"} on {NAME[hero.platform]}</span>
                <div style={{ ...DISPLAY, marginTop: "1.4vmin", fontSize: hero.name.length > 34 ? "5vmin" : "7vmin", fontWeight: 600, maxWidth: "95%" }}>{hero.name}</div>
                {about[hero.id] && <p style={{ marginTop: "1.2vmin", maxWidth: "72vmin", fontSize: "1.7vmin", lineHeight: 1.5, color: "#d7dae2", ...clamp }}>{about[hero.id]}</p>}
                <div className="flex items-baseline" style={{ gap: "1.4vmin", marginTop: "1.6vmin" }}>
                  {isInstalled(hero.id) ? <b style={{ fontSize: "2.4vmin", color: GREEN }}>Installed on this PC</b> : <Price it={hero} size={3} />}
                  {!!hero.discount && <b style={{ fontSize: "1.8vmin", color: GOLD }}>{hero.discount}% off</b>}
                </div>
                <div className="flex items-center" style={{ gap: "1.2vmin", marginTop: "1.8vmin" }}>
                  <button type="button" className="st-btn st-main" data-f={F("hero", 0)} onClick={run("hero", 0)}>View details</button>
                  <button type="button" className="st-btn st-line" aria-pressed={wished(hero.id)} data-f={F("hero", 1)} onClick={run("hero", 1)}>{wished(hero.id) ? "✓ On your wishlist" : "Add to wishlist"}</button>
                  <span className="flex" style={{ gap: "0.2vmin", marginLeft: "auto" }}>
                    {featured.map((f, n) => (
                      <button key={f.id} type="button" aria-label={`Show ${f.name}`} aria-current={f.id === hero.id} onClick={() => { touch(); turned.current = Date.now(); setSpot(n); }} style={{ padding: "1vmin 0.5vmin" }}>
                        <span className="block" style={{ width: f.id === hero.id ? "2.4vmin" : "0.9vmin", height: "0.9vmin", borderRadius: "999px", background: f.id === hero.id ? "#fff" : "rgba(255,255,255,0.45)" }} />
                      </button>
                    ))}
                  </span>
                </div>
              </div>
            </section>

            <div className="flex flex-col" style={{ gap: "1.8vmin", minHeight: 0 }}>
              <section aria-label="Top deals" className="st-panel st-scroll st-list" style={{ flex: "1.3 1 0%", minHeight: 0 }}>
                <div className="st-head">
                  {head("Top deals")}
                  <button type="button" className="st-link" data-f={F("deals", topDeals.length)} onClick={run("deals", topDeals.length)}>See all {deals.length}</button>
                </div>
                {!topDeals.length && <div style={{ fontSize: "1.6vmin", color: T2 }}>No deals right now.</div>}
                {topDeals.map((d, n) => (
                  <button key={d.id} type="button" className="st-row" data-f={F("deals", n)} onClick={run("deals", n)}>
                    <span className="flex-none" style={{ width: THUMB_W, height: "4.5vmin", borderRadius: "0.8vmin", background: `#262a34 center / cover url("${d.art}")` }} />
                    <span className="flex-1" style={{ minWidth: 0 }}>
                      <b className="block" style={{ fontSize: "1.6vmin", lineHeight: 1.25, ...clamp }}>{d.name}</b>
                      <span className="block" style={{ marginTop: "0.2vmin", fontSize: "1.35vmin", color: T2 }}>{NAME[d.platform]}, {d.discount}% off</span>
                    </span>
                    <b className="flex-none" style={{ fontSize: "1.8vmin", color: GREEN }}>{d.price}</b>
                  </button>
                ))}
              </section>
              <section aria-label="What's moving" className="st-panel st-scroll st-list" style={{ flex: "1 1 0%", minHeight: 0 }}>
                <div className="st-head">{head("What's moving")}</div>
                {moving.map((m, n) => (
                  <button key={m.key} type="button" className="st-row" data-f={F("moving", n)} onClick={run("moving", n)}>
                    <span className="flex-none" style={{ width: THUMB_W, height: "4.5vmin", borderRadius: "0.8vmin", background: `#262a34 center / cover url("${m.art}")` }} />
                    <b className="flex-1" style={{ fontSize: "1.6vmin" }}>{m.label}</b>
                    <span className="flex-none" style={{ fontSize: "1.4vmin", color: T2 }}>{m.n} shown</span>
                  </button>
                ))}
              </section>
            </div>

            <section aria-label="New releases" className="st-panel" style={{ minWidth: 0, padding: "2vmin" }}>
              <div className="st-head">
                {head("New releases")}
                <button type="button" className="st-link" data-f={F("fresh", freshRow.length)} onClick={run("fresh", freshRow.length)}>See all {news.length}</button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "1.2vmin" }}>
                {freshRow.map((d, n) => (
                  <button key={d.id} type="button" className="st-tile relative overflow-hidden" data-f={F("fresh", n)} onClick={run("fresh", n)} title={d.name}
                    style={{ ["--ring" as string]: TINT[d.platform], height: TILE_H, background: `#262a34 center / cover url("${d.art}")` }}>
                    <span className="absolute inset-x-0 bottom-0" style={{ padding: "2.4vmin 0.9vmin 0.7vmin", background: "linear-gradient(to top, rgba(6,7,10,0.97) 30%, transparent)" }}>
                      <b style={{ fontSize: "1.35vmin", lineHeight: 1.2, ...clamp }}>{d.name}</b>
                    </span>
                  </button>
                ))}
              </div>
            </section>
            <section aria-label="Browse by platform" className="st-panel" style={{ padding: "2vmin" }}>
              <div className="st-head">{head("Browse by platform")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "1.2vmin" }}>
                {PLATFORMS.map((p, n) => {
                  const count = all.filter((x) => x.platform === p).length;
                  return (
                    <button key={p} type="button" className="st-tile" data-f={F("platforms", n)} onClick={run("platforms", n)} style={{ ["--ring" as string]: TINT[p], height: TILE_H, padding: "0 1.2vmin", background: "rgba(255,255,255,0.04)" }}>
                      <span className="block" style={{ ...DISPLAY, fontSize: "2.2vmin", fontWeight: 600, color: TINT[p] }}>{NAME[p]}</span>
                      <span className="block" style={{ marginTop: "0.8vmin", fontSize: "1.4vmin", color: T2 }}>{count ? `${count} games` : "Not answering"}</span>
                    </button>
                  );
                })}
              </div>
            </section>
        </div>
      )}
    </div>
  );
}
