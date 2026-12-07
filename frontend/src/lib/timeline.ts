/** Timeline maths for the whole-trip timeline (spec US3, FR-025..FR-025i). */

export interface TimelineRange {
  startMs: number;
  endMs: number;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function fractionOf(range: TimelineRange, t: number): number {
  const span = range.endMs - range.startMs;
  return span <= 0 ? 0 : clamp((t - range.startMs) / span, 0, 1);
}

/** The live point: the current time, held at departure before the trip starts (FR-025a). */
export function livePoint(range: TimelineRange, nowMs: number): number {
  return clamp(nowMs, range.startMs, range.endMs);
}

export interface TimelineParts {
  /** grey: start -> live */
  live: number;
  /** blue: live -> forecast limit; hatched after */
  forecast: number;
}

export function timelineParts(
  range: TimelineRange,
  nowMs: number,
  forecastLimitMs: number,
): TimelineParts {
  const live = fractionOf(range, livePoint(range, nowMs));
  return { live, forecast: Math.max(live, fractionOf(range, forecastLimitMs)) };
}

/** Tick offsets in hours: every 2, 4, 6 or 12 h so there are at most ~8 labels. */
export function tickHours(range: TimelineRange): number[] {
  const hours = (range.endMs - range.startMs) / 3_600_000;
  const step = [1, 2, 4, 6, 12, 24].find((s) => hours / s <= 8) ?? 24;
  const ticks: number[] = [];
  for (let h = 0; h <= hours + 1e-9; h += step) ticks.push(h);
  return ticks;
}
