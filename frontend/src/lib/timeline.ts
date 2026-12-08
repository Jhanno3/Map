/** Trip time range maths: the span the map's live clock is held to (spec US3, FR-025a). */

export interface TimelineRange {
  startMs: number;
  endMs: number;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The live point: the current time, held at departure before the trip starts (FR-025a). */
export function livePoint(range: TimelineRange, nowMs: number): number {
  return clamp(nowMs, range.startMs, range.endMs);
}
