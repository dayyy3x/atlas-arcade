import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { gameBytes } from "@/lib/arcadeDisk";

const root = mkdtempSync(join(tmpdir(), "arcade-disk-"));
const file = (p: string, bytes: number) => { mkdirSync(join(root, p, ".."), { recursive: true }); writeFileSync(join(root, p), Buffer.alloc(bytes)); return join(root, p); };
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("gameBytes", () => {
  it("counts a single disc image", () => {
    expect(gameBytes(file("one/game.iso", 1000))).toBe(1000);
  });

  it("counts a .cue sheet together with the tracks it lists", () => {
    file("cue/Track 1.bin", 300);
    file("cue/Track 2.bin", 200);
    const cue = join(root, "cue", "game.cue");
    writeFileSync(cue, 'FILE "Track 1.bin" BINARY\n  TRACK 01 MODE2/2352\nFILE "Track 2.bin" BINARY\n');
    expect(gameBytes(cue)).toBe(300 + 200 + Buffer.byteLength('FILE "Track 1.bin" BINARY\n  TRACK 01 MODE2/2352\nFILE "Track 2.bin" BINARY\n'));
  });

  it("ignores track names that try to leave the game's folder", () => {
    file("outside.bin", 5000);
    const cue = join(root, "cue2", "game.cue");
    mkdirSync(join(root, "cue2"));
    writeFileSync(cue, 'FILE "../outside.bin" BINARY\n');
    expect(gameBytes(cue)).toBeLessThan(5000);
  });

  it("counts a whole dump folder", () => {
    file("dump/PS3_GAME/USRDIR/EBOOT.BIN", 100);
    file("dump/PS3_GAME/USRDIR/data/big.dat", 900);
    expect(gameBytes(join(root, "dump/PS3_GAME/USRDIR/EBOOT.BIN"), join(root, "dump"))).toBe(1000);
  });

  it("counts a Wii U game by the folder around its code folder", () => {
    const rpx = file("wiiu/Game/code/game.rpx", 10);
    file("wiiu/Game/content/level.pak", 90);
    expect(gameBytes(rpx)).toBe(100);
  });

  it("says 0 for a file that isn't there", () => {
    expect(gameBytes(join(root, "missing.iso"))).toBe(0);
  });
});
