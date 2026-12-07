// ATLAS ARCADE — PlayStation-tab interface sounds.
//
// Files are named after the EVENT, not the source clip, so adding a sound is a
// drop-in file drop under public/arcade/sfx/ps/<event>.ogg with no code change.
//
// An event with NO file on disk is simply silent — it is not an error and it is
// not the browser blocking us. Those two have to stay distinguishable, or a
// missing file would pop the "press any key to enable sound" prompt forever.
//
// The map below is the console's interaction grammar: a near-silent tick while
// scanning tiles, a confirm on Ⓐ, its own dismiss sound for Control Center, and
// a longer swell reserved for launching.
//
// AUTOPLAY, the thing that bit us: browsers refuse audio until the page has a
// user gesture, and a GAMEPAD BUTTON IS NOT A GESTURE. Pick up a controller on
// a freshly-loaded page and every sound is silently refused. So unlock listeners
// stay armed until a real click/keypress lands, refusals are counted rather than
// swallowed, and the UI can ask for that one keypress instead of playing dead.

// Three consoles now, three sound sets. Same event grammar, different bank: the PS
// tab plays the player's own console captures, the Xbox tab the 360 dashboard set
// that ships with WinX360 (MIT), the Switch tab a set cut from Kenney's CC0
// Interface pack. "arcade" is the arcade's own bank for the tabs that aren't a
// console — Home, Store, ROMs — so they don't borrow a console's voice. The player
// sent three of those by hand (nav / select / back); the rest of the grammar is
// pitched and layered from those same three so the whole bank stays one voice.
// Banks differ by container, hence the ext map.
export type Bank = "ps" | "xbox" | "switch" | "arcade";
const EXT: Record<Bank, string> = { ps: "ogg", xbox: "mp3", switch: "mp3", arcade: "mp3" };

export type Sfx =
  | "nav"          // tile-to-tile in the rail
  | "card"         // moving along the news-card row, quieter
  | "tab"          // Games ↔ Media
  | "pop"          // moving between console tabs — a short blip, not a chime
  | "boot"         // console power-on swell behind the boot intro
  | "down"         // dropping focus to the card row
  | "up"           // coming back to the rail
  | "select"       // Ⓐ on something that does a thing
  | "launch"       // handing off to Remote Play — the biggest sound here
  | "back"         // Ⓑ / leaving
  | "blocked"      // Ⓐ on a tile that can't act
  | "control"      // PS button — Control Center swell
  | "controlclose" // dismissing Control Center
  | "achievement"; // 360 achievement chime — Xbox bank only

/**
 * Per-event gain. The console's nav tick sits well under its confirm; these are
 * scaled against the music bed (0.15) so the tick reads without nagging.
 */
const GAIN: Record<Sfx, number> = {
  nav: 0.55, card: 0.42, tab: 0.7, pop: 0.5, boot: 0.95, down: 0.6, up: 0.6,
  select: 0.85, launch: 1.0, back: 0.7, blocked: 0.6,
  control: 0.95, controlclose: 0.85, achievement: 0.9,
};

// Several elements per sound so fast scrolling overlaps instead of cutting
// itself off — one shared element would clip every tick at speed. 3 wasn't
// enough for held/rapid d-pad nav (0.34s tick): a 4th press within that window
// wrapped back onto a still-playing element, and restarting an in-flight
// play() throws AbortError → the tick was dropped. 6 + free-voice preference
// (below) keeps every press audible.
const VOICES = 6;

/** Keyed "<bank>:<event>" so both consoles' sets can live in the pool at once. */
let pool: Record<string, HTMLAudioElement[]> = {};
let turn: Record<string, number> = {};
let unlocked = false;
let muted = false;
/** Events with no file on disk for that bank — silent, and that's not an error. */
const missing = new Set<string>();
/** Non-zero means the browser refused a sound — surfaced, not swallowed. */
let refusals = 0;
let onBlocked: (() => void) | null = null;

const fileOf = (bank: Bank, key: Sfx) => `/arcade/sfx/${bank}/${key}.${EXT[bank]}`;

// Each file is fetched once and shared by all of its voices. Letting every voice load
// its own copy meant hundreds of requests at startup, and game art waited behind them.
async function fill(id: string, url: string, voices: HTMLAudioElement[]) {
  let src = url;
  try {
    const r = await fetch(url, { priority: "low" });
    if (r.status === 404) { missing.add(id); return; }
    if (r.ok) src = URL.createObjectURL(await r.blob());
  } catch { /* let the voices load it themselves */ }
  // A voice that was needed sooner already has its own source.
  for (const a of voices) if (!a.src) a.src = src;
}

export function preloadSfx(bank: Bank = "ps") {
  if (typeof window === "undefined" || pool[`${bank}:nav`]) return;
  for (const key of Object.keys(GAIN) as Sfx[]) {
    const id = `${bank}:${key}`;
    pool[id] = Array.from({ length: VOICES }, () => {
      const a = new Audio();
      a.preload = "auto";
      a.volume = GAIN[key];
      // No file yet for this event — stay quiet, don't mistake it for a block.
      a.addEventListener("error", () => missing.add(id), { once: true });
      return a;
    });
    turn[id] = 0;
    void fill(id, fileOf(bank, key), pool[id]);
  }
}

export function sfxBlocked(): boolean { return !unlocked && refusals > 0; }
export function onSfxBlocked(fn: (() => void) | null) { onBlocked = fn; }
export function setSfxMuted(m: boolean) { muted = m; }

// The player's own sound settings, remembered between visits. Separate from
// `muted` above, which is Arcade going quiet while a game has the screen.
export interface AudioPrefs { music: boolean; sfx: boolean }
const PREFS_KEY = "arcade.audio";
let prefs: AudioPrefs | null = null;
export function audioPrefs(): AudioPrefs {
  if (prefs) return prefs;
  let saved: Partial<AudioPrefs> = {};
  try { saved = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? "{}") ?? {}; } catch { /* first visit, or storage off */ }
  return (prefs = { music: saved.music !== false, sfx: saved.sfx !== false });
}
export function setAudioPrefs(next: AudioPrefs) {
  prefs = next;
  try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* still applies until reload */ }
}

/**
 * Arm the unlock. Kept armed until a gesture actually succeeds — a controller
 * can't grant one, so the listeners must survive until the player touches a key or
 * the mouse. Plays one silent sound to confirm the browser really let go.
 */
export function armSfxUnlock() {
  if (typeof window === "undefined" || unlocked) return;
  const attempt = () => {
    preloadSfx("ps");
    preloadSfx("xbox");
    preloadSfx("switch");
    preloadSfx("arcade");
    const probe = Object.keys(pool)
      .filter((id) => !missing.has(id))
      .map((id) => pool[id]?.[0])
      .find((a) => a?.src);
    if (!probe) return;
    const v = probe.volume;
    probe.volume = 0;
    probe.play().then(() => {
      probe.pause(); probe.currentTime = 0; probe.volume = v;
      unlocked = true; refusals = 0;
      window.removeEventListener("pointerdown", attempt);
      window.removeEventListener("keydown", attempt);
    }).catch(() => { probe.volume = v; });
  };
  window.addEventListener("pointerdown", attempt);
  window.addEventListener("keydown", attempt);
  attempt();   // some contexts are already activated
}

/** Events still waiting on a sound file — useful when wiring a new set. */
export function missingSfx(): string[] { return [...missing]; }

export function playSfx(key: Sfx, bank: Bank = "ps") {
  // The player finds the downward-move sound (a whistle) grating on controller nav.
  if (key === "down") return;
  const id = `${bank}:${key}`;
  if (muted || typeof window === "undefined" || missing.has(id) || !audioPrefs().sfx) return;
  preloadSfx(bank);
  const voices = pool[id];
  if (!voices?.length) return;
  // Rotate the starting point, then take the first FREE (paused/ended) voice
  // from there — so a rapid retrigger grabs a fresh element instead of
  // restarting one that's still playing (the restart is what dropped ticks).
  // Fall back to the rotated slot only when every voice is busy.
  const start = (turn[id] ?? 0) % voices.length;
  turn[id] = start + 1;
  let a = voices[start];
  for (let k = 0; k < voices.length; k++) {
    const v = voices[(start + k) % voices.length];
    if (v.paused || v.ended) { a = v; break; }
  }
  try {
    if (!a.src) a.src = fileOf(bank, key);
    // Only rewind once metadata exists — seeking a still-loading element throws
    // and would abort the whole tick (dropped the first sounds on cold load).
    if (a.readyState > 0) a.currentTime = 0;
    a.play().then(() => { unlocked = true; }).catch((e: DOMException) => {
      // A 404 surfaces as NotSupportedError — that's a missing file, not the
      // browser refusing us, and must not raise the "press a key" prompt.
      if (a.error || e?.name === "NotSupportedError") { missing.add(id); return; }
      // AbortError = our own fast retrigger interrupted this play. Benign — it
      // must NOT count as a browser refusal, or fast nav pops the prompt.
      if (e?.name === "AbortError") return;
      refusals += 1;
      onBlocked?.();
    });
  } catch { /* element mid-load — skipping one tick is fine */ }
}
