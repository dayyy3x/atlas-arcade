// ATLAS ARCADE — reading a controller. Kept apart from the launcher so it can be tested.
//
// Standard mapping: A=0, B=1, Y=3, LB=4, RB=5, d-pad 12-15, guide/PS=16. The left stick
// counts as the d-pad once it's pushed past the dead zone.

export interface PadState { l: boolean; r: boolean; u: boolean; d: boolean; a: boolean; b: boolean; y: boolean; lb: boolean; rb: boolean; ps: boolean }
export type Dir = "l" | "r" | "u" | "d";

export const DEAD_ZONE = 0.55;
/** Holding a direction moves once, again after HOLD_DELAY, then every HOLD_RATE ms. */
export const HOLD_DELAY = 340, HOLD_RATE = 90;

export function readPad(gp: { buttons: readonly { pressed: boolean }[]; axes: readonly number[] }): PadState {
  const bt = (i: number) => !!gp.buttons[i]?.pressed;
  const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
  return {
    l: bt(14) || ax < -DEAD_ZONE, r: bt(15) || ax > DEAD_ZONE, u: bt(12) || ay < -DEAD_ZONE, d: bt(13) || ay > DEAD_ZONE,
    a: bt(0), b: bt(1), y: bt(3), lb: bt(4), rb: bt(5), ps: bt(16),
  };
}

/** The first connected controller, if any. */
export function firstPad<T>(pads: readonly (T | null)[]): T | null {
  for (const p of pads) if (p) return p;
  return null;
}

/** Hold-to-repeat: call every frame with whether the direction is held; true means move now. */
export function makeRepeater() {
  const next: Record<Dir, number> = { l: 0, r: 0, u: 0, d: 0 };
  return (held: boolean, k: Dir, now: number): boolean => {
    if (!held) { next[k] = 0; return false; }
    if (!next[k]) { next[k] = now + HOLD_DELAY; return true; }
    if (now >= next[k]) { next[k] = now + HOLD_RATE; return true; }
    return false;
  };
}
