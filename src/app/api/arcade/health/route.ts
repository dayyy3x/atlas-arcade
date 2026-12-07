// ATLAS ARCADE — what works, what doesn't, and how to fix it.
// Read-only. Reports whether a needed file exists; never its contents.

import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { CEMU_HOME, EMUS, lastLaunch, type EmuId } from "@/lib/arcadeEmulators";
import { resolveApp } from "@/lib/externalApps";
import { GET as library } from "../library/route";
import { GET as psn } from "../psn/route";
import { GET as ps1 } from "../ps1/route";
import { GET as ps2 } from "../ps2/route";
import { GET as ps3 } from "../ps3/route";
import { GET as nintendo } from "../switch/route";
import { GET as xbox } from "../xbox/route";

export const dynamic = "force-dynamic";

export interface HealthItem {
  id: string;
  name: string;
  status: "ok" | "warn" | "bad";
  detail: string;
  fix: string | null;
  /** PSN only: there is a saved sign-in that can be removed. */
  linked?: boolean;
}

type Feed = { ok?: boolean; error?: string | null; linked?: boolean; bios?: boolean; games?: { platform?: string; blocked?: string | null; installed?: boolean }[] };
const read = async (get: (req: Request) => Response | Promise<Response>, req: Request): Promise<Feed> => {
  try { return await (await get(req)).json(); }
  catch (e) { return { ok: false, error: String((e as Error)?.message ?? e) }; }
};

const count = (n: number) => `${n} game${n === 1 ? "" : "s"}`;
const hasFiles = (dir: string) => { try { return readdirSync(dir).length > 0; } catch { return false; } };

function emulator(id: EmuId, label: string, games: number, missing: { detail: string; fix: string } | null): HealthItem {
  const emu = EMUS[id];
  const base = { id, name: `${label} (${emu.name})` };
  if (!existsSync(emu.exe)) return { ...base, status: "bad", detail: `${emu.name} wasn't found on this PC.`, fix: `Put ${emu.name} back at ${emu.exe}.` };
  if (missing) return { ...base, status: "bad", ...missing };
  const last = lastLaunch(id);
  if (last && !last.ok) return { ...base, status: "warn", detail: `${last.game} didn't start last time: ${last.error}`, fix: "Fix that, or try another game." };
  if (!games) return { ...base, status: "warn", detail: "Ready, but no games were found.", fix: "Check that the drive with your games is connected." };
  return { ...base, status: "ok", detail: `${count(games)} found${last ? `. ${last.game} started last time` : ". Not tried since Arcade's server started"}.`, fix: null };
}

export async function GET(req: Request) {
  const [steam, sony, nin, p1, p2, p3, xb] = await Promise.all([
    ...[library, psn, nintendo, ps1, ps2, ps3].map((g) => read(g, req)),
    // Xbox reads a title id from its URL; without one it returns the library.
    read(xbox, new Request(new URL("/api/arcade/xbox", req.url))),
  ]);
  const n = (f: Feed) => f.games?.length ?? 0;
  const items: HealthItem[] = [];

  items.push(steam.ok
    ? { id: "steam", name: "Steam", status: "ok", detail: `${count(n(steam))} installed.`, fix: null }
    : { id: "steam", name: "Steam", status: "bad", detail: steam.error || "Steam couldn't be read.", fix: "Install Steam or connect the drive it's on." });

  items.push(sony.linked === false
    ? { id: "psn", name: "PlayStation Network", status: "warn", linked: false, detail: "Not linked, so your PS5 games and friends don't show.", fix: "Open the PlayStation section and choose Link PSN." }
    : sony.ok && !sony.error
      ? { id: "psn", name: "PlayStation Network", status: "ok", linked: true, detail: `Linked. ${count(n(sony))} and apps on your account.`, fix: null }
      : { id: "psn", name: "PlayStation Network", status: "bad", linked: true, detail: sony.error || "PSN didn't answer.", fix: "If the token expired, open the PlayStation section and paste a new one in Link PSN." });

  const remote = resolveApp("psremote");
  items.push(remote?.exe
    ? { id: "psremote", name: "PS Remote Play", status: "ok", detail: "Installed.", fix: null }
    : { id: "psremote", name: "PS Remote Play", status: "bad", detail: "Not installed.", fix: "Install PS Remote Play from PlayStation's website." });

  const xbInstalled = (xb.games ?? []).filter((g) => g.installed).length;
  items.push(xb.ok && !xb.error
    ? { id: "xbox", name: "Xbox", status: "ok", detail: `${count(xbInstalled)} installed, ${count(n(xb))} listed.`, fix: null }
    : { id: "xbox", name: "Xbox", status: "bad", detail: xb.error || "Xbox data couldn't be read.", fix: "Open the Xbox app and sign in, then check again." });

  const keys = join(process.env.APPDATA ?? "", "Ryujinx", "system", "prod.keys");
  items.push(emulator("ryujinx", "Switch", (nin.games ?? []).filter((g) => g.platform === "switch").length,
    existsSync(keys) ? null : { detail: "Ryujinx has no keys file.", fix: "Dump the keys from your own Switch and add them in Ryujinx." }));
  items.push(emulator("cemu", "Wii U", (nin.games ?? []).filter((g) => g.platform === "wiiu").length,
    existsSync([CEMU_HOME, "portable", "keys.txt"].join("\\")) ? null : { detail: "Cemu has no disc keys file.", fix: "Add the disc keys from your own games to Cemu's keys.txt." }));
  items.push(emulator("duckstation", "PS1", n(p1),
    p1.bios ? null : { detail: `No PS1 BIOS, so ${count(n(p1))} can't start.`, fix: "Dump the BIOS from your own PS1 and put it in the PS1 BIOS folder." }));
  items.push(emulator("pcsx2", "PS2", n(p2),
    p2.bios ? null : { detail: "No PS2 BIOS.", fix: "Dump the BIOS from your own PS2 and put it in PCSX2's bios folder." }));

  const firmware = hasFiles(join(dirname(EMUS.rpcs3.exe), "dev_flash", "vsh", "module"));
  const ps3Item = emulator("rpcs3", "PS3", n(p3),
    firmware ? null : { detail: "The PS3 firmware isn't installed.", fix: "Install Sony's PS3 system software in RPCS3 (File, Install Firmware)." });
  const wrongDiscs = (p3.games ?? []).filter((g) => g.blocked).length;
  if (wrongDiscs && ps3Item.status === "ok") {
    ps3Item.status = "warn";
    ps3Item.detail = `${count(n(p3))} found, but ${wrongDiscs} can't start because ${wrongDiscs === 1 ? "it's a PS1 or PS2 disc" : "they're PS1 or PS2 discs"}.`;
    ps3Item.fix = "Those belong in the PS1 or PS2 games folder.";
  }
  items.push(ps3Item);

  return Response.json({ ok: true, checkedAt: Date.now(), items }, { headers: { "Cache-Control": "no-store" } });
}
