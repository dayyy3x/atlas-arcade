// ATLAS ARCADE — unified STORE feed. Steam + PlayStation + Xbox, one shape.
//
// All three are read server-side with no keys:
//   • Steam       — store.steampowered.com/api/featuredcategories (specials,
//                   top sellers, coming soon) with real cent prices + capsules.
//   • PlayStation — the category grid its own store website reads. It only answers
//                   queries it already knows, so each is named by a hash. Sony can
//                   retire one, which is why there are two.
//   • Xbox        — the PC Game Pass catalog (sigls) resolved through
//                   displaycatalog for titles + art.
//
// Fail-soft: each source is independent; a source that errors reuses its last
// good rows and flips the payload's `stale` tell (same contract HomeTab reads).
// SWR: once warm we always answer instantly and refresh in the background.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

export type Platform = "steam" | "playstation" | "xbox";
export interface StoreItem {
  id: string;
  platform: Platform;
  name: string;
  art: string;          // wide art for the card
  price: string;        // display price ("" when unknown)
  origPrice?: string;   // struck-through original
  discount?: number;    // percent off, positive int
  badge?: string;       // "Game Pass" | "Coming Soon" | "Free"
  url: string;          // opens the real store page
}
export interface StoreRow { key: string; title: string; platform: Platform; items: StoreItem[] }
export interface StoreResult {
  ok: boolean;
  rows: StoreRow[];
  fetchedAt: string;
  ageMs: number;
  stale: boolean;
  source: "web";
}

async function timedFetch(url: string, opts: RequestInit = {}, ms = 12000): Promise<Response> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ac.signal, cache: "no-store", headers: { "User-Agent": UA, ...(opts.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
}

const money = (cents: number) => (cents > 0 ? `$${(cents / 100).toFixed(2)}` : "Free");

// ── Steam ────────────────────────────────────────────────────────────
async function steamRows(): Promise<StoreRow[]> {
  const j = await (await timedFetch("https://store.steampowered.com/api/featuredcategories/?cc=us&l=en")).json();
  const toItem = (x: {
    id: number; name: string; discounted?: boolean; discount_percent?: number;
    original_price?: number; final_price?: number; large_capsule_image?: string; header_image?: string;
  }, comingSoon = false): StoreItem => ({
    id: `steam:${x.id}`,
    platform: "steam",
    name: x.name,
    art: x.large_capsule_image || x.header_image || "",
    price: comingSoon ? "" : money(x.final_price ?? 0),
    origPrice: x.discounted && x.original_price ? money(x.original_price) : undefined,
    discount: x.discounted && x.discount_percent ? x.discount_percent : undefined,
    badge: comingSoon ? "Coming Soon" : (x.final_price ?? 1) === 0 ? "Free" : undefined,
    url: `https://store.steampowered.com/app/${x.id}`,
  });
  // Valve's own hardware shows up in top-sellers with black placeholder art —
  // it's not a game and looks broken in the rail, so drop it.
  const HW = /\b(steam\s*(machine|deck|controller|link|frame)|valve\s*index|steam\s*vr)\b/i;
  const rows: StoreRow[] = [];
  const push = (key: string, title: string, arr: unknown[] | undefined, cs = false) => {
    const items = (arr ?? []).map((x) => toItem(x as Parameters<typeof toItem>[0], cs)).filter((i) => i.name && i.art && !HW.test(i.name)).slice(0, 18);
    if (items.length) rows.push({ key, title, platform: "steam", items });
  };
  push("steam-specials", "Steam · On Sale", j?.specials?.items);
  push("steam-new", "Steam · New Releases", j?.new_releases?.items);
  push("steam-top", "Steam · Top Sellers", j?.top_sellers?.items);
  push("steam-soon", "Steam · Coming Soon", j?.coming_soon?.items, true);
  return rows;
}

const searched = new Map<string, { at: number; items: StoreItem[] }>();
/** Steam's public store search. Remembered briefly so typing back and forth doesn't repeat it. */
export async function searchSteam(q: string): Promise<StoreItem[]> {
  const key = q.toLowerCase(), hit = searched.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.items;
  const r = await timedFetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&cc=us&l=en`, {}, 8000);
  if (!r.ok) throw new Error(`Steam search answered ${r.status}`);
  const j = (await r.json()) as { items?: { type?: string; id: number; name: string; tiny_image?: string; price?: { initial?: number; final?: number } }[] };
  const items = (j.items ?? []).filter((x) => x.type === "app" && x.name).map((x): StoreItem => {
    const was = x.price?.initial ?? 0, now = x.price?.final ?? 0, off = was > now;
    return {
      id: `steam:${x.id}`, platform: "steam", name: x.name,
      art: `https://cdn.cloudflare.steamstatic.com/steam/apps/${x.id}/header.jpg`,
      // No price can mean free, unreleased or not sold here, so it isn't called free.
      price: x.price ? money(now) : "",
      origPrice: off ? money(was) : undefined,
      discount: off ? Math.round((1 - now / was) * 100) : undefined,
      url: `https://store.steampowered.com/app/${x.id}`,
    };
  });
  if (searched.size > 100) searched.clear();
  searched.set(key, { at: Date.now(), items });
  return items;
}

// ── PlayStation ──────────────────────────────────────────────────────
interface PsProduct {
  __typename?: string; id?: string; name?: string; storeDisplayClassification?: string;
  media?: { type?: string; url?: string; role?: string }[];
  price?: { basePrice?: string; discountedPrice?: string; discountText?: string; isFree?: boolean };
}
function psArt(media: PsProduct["media"]): string {
  const want = ["FOUR_BY_THREE_BANNER", "BACKGROUND", "MASTER", "EDITION_KEY_ART", "GAMEHUB_COVER_ART"];
  const imgs = (media ?? []).filter((m) => m.type === "IMAGE" && m.url);
  for (const role of want) { const hit = imgs.find((m) => m.role === role); if (hit?.url) return hit.url; }
  return imgs[0]?.url ?? "";
}
const PS_GRID = ["4ce7d410a4db2c8b635a48c1dcec375906ff63b19dadd87e073f8fd0c0481d35", "9845afc0dbaab4965f6563fffc703f588c8e76792000e8610843b8d3ee9c4c09"];
const PS_DEALS = "3f772501-f6f8-49b7-abac-874a88ca4897", PS_NEW = "e1699f77-77e1-43ca-a296-26d08abacb0f";

/** Deals come back as products, new games as concepts (a game with several editions). */
async function psGrid(category: string): Promise<{ concept: boolean; p: PsProduct }[]> {
  for (const sha256Hash of PS_GRID) {
    const q = new URLSearchParams({
      operationName: "categoryGridRetrieve",
      variables: JSON.stringify({ id: category, pageArgs: { size: 24, offset: 0 }, sortBy: null, filterBy: [], facetOptions: [] }),
      extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash } }),
    });
    const j = await (await timedFetch(`https://web.np.playstation.com/api/graphql/v1/op?${q}`, {
      headers: { "content-type": "application/json", "x-psn-store-locale-override": "en-US" },
    })).json().catch(() => null);
    const g = j?.data?.categoryGridRetrieve as { products?: PsProduct[] | null; concepts?: PsProduct[] | null } | undefined;
    if (g?.products?.length) return g.products.map((p) => ({ concept: false, p }));
    if (g?.concepts?.length) return g.concepts.map((p) => ({ concept: true, p }));
  }
  return [];
}
async function playstationRows(): Promise<StoreRow[]> {
  const [deals, latest] = await Promise.all([psGrid(PS_DEALS).catch(() => []), psGrid(PS_NEW).catch(() => [])]);
  const seen = new Set<string>();
  const toItem = ({ concept, p }: { concept: boolean; p: PsProduct }): StoreItem | null => {
    if (!p.id || !p.name || /ADD_ON|ADDON/i.test(p.storeDisplayClassification || "")) return null;
    const art = psArt(p.media);
    if (!art) return null;
    const disc = p.price?.discountText?.match(/(\d+)/)?.[1];
    return {
      id: concept ? `psn:concept-${p.id}` : `psn:${p.id}`,
      platform: "playstation",
      name: p.name,
      art,
      price: p.price?.isFree ? "Free" : (p.price?.discountedPrice ?? p.price?.basePrice ?? ""),
      origPrice: p.price?.discountedPrice && p.price?.basePrice && p.price.discountedPrice !== p.price.basePrice ? p.price.basePrice : undefined,
      discount: disc ? Number(disc) : undefined,
      url: `https://store.playstation.com/en-us/${concept ? "concept" : "product"}/${p.id}`,
    };
  };
  const mk = (arr: { concept: boolean; p: PsProduct }[]) => arr.map(toItem).filter((x): x is StoreItem => !!x)
    .filter((i) => (seen.has(i.id) ? false : seen.add(i.id))).slice(0, 18);
  const rows: StoreRow[] = [];
  const dealItems = mk(deals), latestItems = mk(latest);
  if (dealItems.length) rows.push({ key: "psn-deals", title: "PlayStation · Deals", platform: "playstation", items: dealItems });
  if (latestItems.length) rows.push({ key: "psn-latest", title: "PlayStation · New Releases", platform: "playstation", items: latestItems });
  return rows;
}

// ── Xbox (PC Game Pass catalog) ──────────────────────────────────────
const GP_ALL = "fdd9e2a7-0fee-49f6-ad69-4354098401ff"; // PC Game Pass — all games
interface XbImage { ImagePurpose?: string; Uri?: string }
interface XbProduct {
  ProductId?: string;
  LocalizedProperties?: { ProductTitle?: string; Images?: XbImage[] }[];
}
function xbArt(imgs: XbImage[] | undefined): string {
  const want = ["TitledHeroArt", "SuperHeroArt", "BrandedKeyArt", "Poster", "BoxArt"];
  for (const p of want) {
    const hit = (imgs ?? []).find((i) => i.ImagePurpose === p && i.Uri);
    if (hit?.Uri) return hit.Uri.startsWith("//") ? `https:${hit.Uri}` : hit.Uri;
  }
  const first = (imgs ?? []).find((i) => i.Uri)?.Uri;
  return first ? (first.startsWith("//") ? `https:${first}` : first) : "";
}
async function xboxRows(): Promise<StoreRow[]> {
  const sigl = await (await timedFetch(`https://catalog.gamepass.com/sigls/v2?id=${GP_ALL}&language=en-us&market=US`)).json();
  const ids = (Array.isArray(sigl) ? sigl : []).map((x: { id?: string }) => x.id).filter(Boolean).slice(0, 24);
  if (!ids.length) return [];
  const dc = await (await timedFetch(
    `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${ids.join(",")}&market=US&languages=en-US&MS-CV=DGU1mcuYo0WMMp+F.1`,
  )).json();
  const items: StoreItem[] = ((dc?.Products ?? []) as XbProduct[]).map((p): StoreItem | null => {
    const loc = p.LocalizedProperties?.[0];
    const art = xbArt(loc?.Images);
    if (!p.ProductId || !loc?.ProductTitle || !art) return null;
    return {
      id: `xbox:${p.ProductId}`,
      platform: "xbox",
      name: loc.ProductTitle,
      art,
      price: "",
      badge: "Game Pass",
      url: `https://www.microsoft.com/store/productId/${p.ProductId}`,
    };
  }).filter((x): x is StoreItem => !!x).slice(0, 18);
  return items.length ? [{ key: "xbox-gp", title: "Xbox · On Game Pass", platform: "xbox", items }] : [];
}

// ── per-title detail (cinematic detail page) ─────────────────────────
export interface StoreDetail {
  id: string;
  platform: Platform;
  name: string;
  description: string;
  art: string;           // wide hero
  portrait: string;
  screenshots: string[];
  trailer: string | null; // HLS url when available
  genres: string[];
  rating: string | null;  // e.g. Metacritic score
  platforms: string[];
  price: string;
  origPrice?: string;
  discount?: number;
  badge?: string;
  url: string;
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

async function steamDetail(appid: string): Promise<StoreDetail | null> {
  const j = await (await timedFetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=en`)).json();
  const d = j?.[appid]?.data;
  if (!d) return null;
  const po = d.price_overview;
  return {
    id: `steam:${appid}`, platform: "steam", name: d.name,
    description: stripTags(d.short_description || d.about_the_game || ""),
    art: d.background_raw || d.background || d.header_image || "",
    portrait: d.header_image || "",
    screenshots: (d.screenshots ?? []).map((s: { path_full: string }) => s.path_full).slice(0, 12),
    trailer: d.movies?.[0]?.hls_h264 || d.movies?.[0]?.mp4?.max || null,
    genres: (d.genres ?? []).map((g: { description: string }) => g.description).slice(0, 4),
    rating: d.metacritic?.score ? String(d.metacritic.score) : null,
    platforms: [d.platforms?.windows && "PC", d.platforms?.mac && "Mac", d.platforms?.linux && "Linux"].filter(Boolean) as string[],
    price: d.is_free ? "Free" : po ? money(po.final) : "",
    origPrice: po?.discount_percent ? money(po.initial) : undefined,
    discount: po?.discount_percent || undefined,
    url: `https://store.steampowered.com/app/${appid}`,
  };
}

async function xboxDetail(bigId: string): Promise<StoreDetail | null> {
  const dc = await (await timedFetch(
    `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${bigId}&market=US&languages=en-US&MS-CV=DGU1mcuYo0WMMp+F.1`,
  )).json();
  const p = (dc?.Products ?? [])[0] as (XbProduct & { Properties?: { Category?: string; SubCategory?: string } }) | undefined;
  const loc = p?.LocalizedProperties?.[0] as ({ ProductTitle?: string; ProductDescription?: string; Images?: XbImage[] }) | undefined;
  if (!p?.ProductId || !loc?.ProductTitle) return null;
  const shots = (loc.Images ?? []).filter((i) => i.ImagePurpose === "Screenshot" && i.Uri)
    .map((i) => (i.Uri!.startsWith("//") ? `https:${i.Uri}` : i.Uri!)).slice(0, 12);
  return {
    id: `xbox:${p.ProductId}`, platform: "xbox", name: loc.ProductTitle,
    description: stripTags(loc.ProductDescription || ""),
    art: xbArt(loc.Images), portrait: xbArt(loc.Images),
    screenshots: shots, trailer: null,
    genres: [p.Properties?.Category, p.Properties?.SubCategory].filter(Boolean) as string[],
    rating: null, platforms: ["Xbox", "PC"],
    price: "", badge: "Game Pass",
    url: `https://www.microsoft.com/store/productId/${p.ProductId}`,
  };
}

async function psDetail(pid: string): Promise<StoreDetail | null> {
  const path = pid.startsWith("concept-") ? `concept/${pid.slice(8)}` : `product/${pid}`;
  const html = await (await timedFetch(`https://store.playstation.com/en-us/${path}`)).text();
  const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  const apollo = (JSON.parse(m[1])?.props?.apolloState ?? {}) as Record<string, PsProduct & { descriptions?: { value?: string }[]; longText?: string }>;
  const key = Object.keys(apollo).find((k) => k.startsWith("Product:") && (apollo[k].id === pid || k.includes(pid)));
  const p = key ? apollo[key] : Object.values(apollo).find((v) => v.__typename === "Product");
  if (!p) return null;
  const imgs = (p.media ?? []).filter((x) => x.type === "IMAGE" && x.url);
  const shots = imgs.filter((x) => /SCREENSHOT|PREVIEW/i.test(x.role || "")).map((x) => x.url!).slice(0, 12);
  const desc = p.descriptions?.[0]?.value || p.longText || "";
  const conceptDesc = Object.values(apollo).find((v) => (v as { __typename?: string }).__typename === "Concept") as { longText?: string; description?: string } | undefined;
  return {
    id: `psn:${pid}`, platform: "playstation", name: p.name || "",
    description: stripTags(desc || conceptDesc?.longText || conceptDesc?.description || ""),
    art: psArt(p.media), portrait: imgs.find((x) => /MASTER|PORTRAIT/i.test(x.role || ""))?.url || psArt(p.media),
    screenshots: shots, trailer: null,
    genres: [], rating: null,
    platforms: ((p as { platforms?: string[] }).platforms ?? []),
    price: p.price?.isFree ? "Free" : (p.price?.discountedPrice ?? p.price?.basePrice ?? ""),
    origPrice: p.price?.discountedPrice && p.price?.basePrice && p.price.discountedPrice !== p.price.basePrice ? p.price.basePrice : undefined,
    discount: p.price?.discountText?.match(/(\d+)/) ? Number(p.price!.discountText!.match(/(\d+)/)![1]) : undefined,
    url: `https://store.playstation.com/en-us/${path}`,
  };
}

const detailCache = new Map<string, { at: number; d: StoreDetail }>();
export async function getStoreDetail(id: string): Promise<StoreDetail | null> {
  const cached = detailCache.get(id);
  if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached.d;
  const [platform, raw] = [id.split(":")[0], id.slice(id.indexOf(":") + 1)];
  let d: StoreDetail | null = null;
  try {
    if (platform === "steam") d = await steamDetail(raw);
    else if (platform === "xbox") d = await xboxDetail(raw);
    else if (platform === "psn") d = await psDetail(raw);
  } catch { d = null; }
  if (d) detailCache.set(id, { at: Date.now(), d });
  return d;
}

// ── aggregate + SWR cache ────────────────────────────────────────────
const last: Partial<Record<Platform, StoreRow[]>> = {};
let cache: { at: number; rows: StoreRow[]; stale: boolean } | null = null;
let inflight: Promise<{ rows: StoreRow[]; stale: boolean }> | null = null;

async function compute(): Promise<{ rows: StoreRow[]; stale: boolean }> {
  const [steam, psn, xbox] = await Promise.allSettled([steamRows(), playstationRows(), xboxRows()]);
  let stale = false;
  const take = (p: Platform, r: PromiseSettledResult<StoreRow[]>): StoreRow[] => {
    if (r.status === "fulfilled" && r.value.length) { last[p] = r.value; return r.value; }
    stale = true;                    // this source failed this cycle
    return last[p] ?? [];            // reuse last good, or nothing
  };
  // Interleave platforms so the top of the page isn't three Steam rails in a row.
  const s = take("steam", steam), p = take("playstation", psn), x = take("xbox", xbox);
  const rows: StoreRow[] = [];
  const maxLen = Math.max(s.length, p.length, x.length);
  for (let i = 0; i < maxLen; i++) { if (s[i]) rows.push(s[i]); if (p[i]) rows.push(p[i]); if (x[i]) rows.push(x[i]); }
  return { rows, stale: stale && rows.length > 0 };
}

export async function getStore(): Promise<StoreResult> {
  const FRESH = 30 * 60 * 1000;
  const wrap = (c: { at: number; rows: StoreRow[]; stale: boolean }): StoreResult => ({
    ok: c.rows.length > 0, rows: c.rows, fetchedAt: new Date(c.at).toISOString(),
    ageMs: Date.now() - c.at, stale: c.stale, source: "web",
  });
  if (cache) {
    if (Date.now() - cache.at > FRESH / 2 && !inflight) {
      inflight = compute().then((r) => { cache = { at: Date.now(), ...r }; return r; })
        .catch(() => ({ rows: cache!.rows, stale: true })).finally(() => { inflight = null; });
    }
    return wrap(cache);
  }
  if (!inflight) inflight = compute().then((r) => { cache = { at: Date.now(), ...r }; return r; }).finally(() => { inflight = null; });
  const r = await inflight;
  return wrap(cache ?? { at: Date.now(), ...r });
}

// Warm on server start so the first entry into the Store tab is instant.
void getStore().catch(() => {});
