// ATLAS ARCADE — "Official news from PlayStation", the block the real PS5 home
// screen shows under the tile rail. Sourced from the public PlayStation.Blog
// RSS feed: keyless, no account, no scraping of anything gated.
//
// Served through here rather than fetched client-side because the feed sends no
// CORS header. Cached 30 min; a fetch failure serves the last good copy rather
// than blanking the screen.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { freshness } from "@/lib/steamLocal";

export const dynamic = "force-dynamic";

const exec = promisify(execFile);
const FEED = "https://blog.playstation.com/feed/";
const TTL = 30 * 60_000;

export interface PsPost {
  title: string;
  link: string;
  date: string;
  excerpt: string;
  image: string | null;
}

let cache: { at: number; posts: PsPost[] } | null = null;

const strip = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8216;|&lsquo;/g, "‘")
    .replace(/&#8220;|&ldquo;/g, "“")
    .replace(/&#8221;|&rdquo;/g, "”")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();

const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? strip(m[1]) : "";
};

function parse(xml: string): PsPost[] {
  const out: PsPost[] = [];
  for (const item of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const title = tag(item, "title");
    if (!title) continue;
    const imgs = [...item.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    out.push({
      title,
      link: tag(item, "link"),
      date: tag(item, "pubDate"),
      excerpt: tag(item, "description").slice(0, 240),
      image: imgs[0] ?? null,
    });
  }
  return out;
}

// Announcement/text posts carry no <img> in the RSS item, so the card came up
// blank. The real thumbnail is the post page's og:image — fetch it just for the
// posts that need one (a few per feed), in parallel, failures left null.
async function ogImage(link: string): Promise<string | null> {
  if (!link) return null;
  try {
    const { stdout } = await exec("curl", ["-s", "-m", "12", "-A", "Mozilla/5.0", link], {
      maxBuffer: 4 * 1024 * 1024, timeout: 15_000,
    });
    const m = stdout.match(/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/i)
      ?? stdout.match(/<meta[^>]*content="([^"]+)"[^>]*property="og:image"/i);
    return m?.[1] ?? null;
  } catch { return null; }
}

export async function GET() {
  if (cache && Date.now() - cache.at < TTL) {
    return Response.json({ ok: true, posts: cache.posts, ...freshness("web", cache.at) });
  }
  try {
    // curl, not fetch: undici's fingerprint gets throttled by some of these
    // CDNs where curl on the same box sails through.
    const { stdout } = await exec("curl", ["-s", "-m", "20", "-A", "Mozilla/5.0", FEED], {
      maxBuffer: 8 * 1024 * 1024, timeout: 25_000,
    });
    const posts = parse(stdout);
    if (!posts.length) throw new Error("feed parsed to zero posts");
    await Promise.all(posts.map(async (p) => { if (!p.image) p.image = await ogImage(p.link); }));
    cache = { at: Date.now(), posts };
    return Response.json({ ok: true, posts, ...freshness("web", cache.at) });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (cache) {
      return Response.json({ ok: true, posts: cache.posts, error: msg, ...freshness("web", cache.at, true) });
    }
    return Response.json({ ok: false, posts: [], error: msg }, { status: 502 });
  }
}
