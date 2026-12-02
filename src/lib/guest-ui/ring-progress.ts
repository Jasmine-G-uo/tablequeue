/** Places on the ring's fixed scale: ten or more parties ahead shows an empty ring. */
const SCALE = 10;
/** A waiting ring never closes; only being called fills it. */
const WAITING_MAX = 0.9;

/**
 * How much of the status ring is filled, from 0 to 1 (#14 final design, ring V1): a fixed
 * ten-place scale while waiting, so the arc grows as parties ahead leave, and a full ring when
 * called.
 */
export function ringProgress(status: "waiting" | "called", ahead: number): number {
  if (status === "called") return 1;
  return (WAITING_MAX * (SCALE - Math.min(ahead, SCALE))) / SCALE;
}
