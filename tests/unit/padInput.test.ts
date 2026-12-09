import { describe, expect, it } from "vitest";
import { DEAD_ZONE, HOLD_DELAY, HOLD_RATE, firstPad, makeRepeater, readPad } from "@/components/arcade/padInput";

const pad = (pressed: number[] = [], axes: number[] = [0, 0, 0, 0]) => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
  axes,
});

describe("readPad", () => {
  it("reads nothing from a controller at rest", () => {
    expect(Object.values(readPad(pad())).some(Boolean)).toBe(false);
  });

  it("maps the standard buttons", () => {
    const s = readPad(pad([0, 1, 3, 4, 5, 16]));
    expect(s).toMatchObject({ a: true, b: true, y: true, lb: true, rb: true, ps: true });
  });

  it("maps the d-pad", () => {
    expect(readPad(pad([12]))).toMatchObject({ u: true, d: false, l: false, r: false });
    expect(readPad(pad([13]))).toMatchObject({ d: true });
    expect(readPad(pad([14]))).toMatchObject({ l: true });
    expect(readPad(pad([15]))).toMatchObject({ r: true });
  });

  it("treats the left stick as the d-pad only past the dead zone", () => {
    expect(readPad(pad([], [DEAD_ZONE - 0.05, 0]))).toMatchObject({ r: false });
    expect(readPad(pad([], [0.9, 0]))).toMatchObject({ r: true });
    expect(readPad(pad([], [-0.9, 0]))).toMatchObject({ l: true });
    expect(readPad(pad([], [0, -0.9]))).toMatchObject({ u: true });
    expect(readPad(pad([], [0, 0.9]))).toMatchObject({ d: true });
  });

  it("copes with a controller that reports fewer buttons or axes", () => {
    expect(readPad({ buttons: [{ pressed: true }], axes: [] })).toMatchObject({ a: true, ps: false, l: false });
  });
});

describe("firstPad", () => {
  it("skips empty slots", () => {
    expect(firstPad([null, null, "pad"])).toBe("pad");
    expect(firstPad([null])).toBeNull();
  });
});

describe("hold to repeat", () => {
  it("moves on press, again after the delay, then at a steady rate", () => {
    const repeat = makeRepeater();
    expect(repeat(true, "r", 0)).toBe(true);
    expect(repeat(true, "r", HOLD_DELAY - 1)).toBe(false);
    expect(repeat(true, "r", HOLD_DELAY)).toBe(true);
    expect(repeat(true, "r", HOLD_DELAY + HOLD_RATE - 1)).toBe(false);
    expect(repeat(true, "r", HOLD_DELAY + HOLD_RATE)).toBe(true);
  });

  it("starts over after the direction is let go", () => {
    const repeat = makeRepeater();
    repeat(true, "d", 0);
    expect(repeat(false, "d", 10)).toBe(false);
    expect(repeat(true, "d", 20)).toBe(true);
  });

  it("keeps each direction separate", () => {
    const repeat = makeRepeater();
    expect(repeat(true, "l", 0)).toBe(true);
    expect(repeat(true, "u", 5)).toBe(true);
  });
});
