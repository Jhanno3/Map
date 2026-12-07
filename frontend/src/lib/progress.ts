/**
 * Where the truck is expected to be at a given time (research.md R5).
 * A schedule is a list of knots (time ms, meters) that only move forward; flat parts are pauses.
 */
export interface Knot {
  t: number;
  m: number;
}

export function metersAtTime(knots: Knot[], t: number): number {
  if (knots.length === 0) return 0;
  const first = knots[0]!;
  const last = knots[knots.length - 1]!;
  if (t <= first.t) return first.m;
  if (t >= last.t) return last.m;
  let lo = 0;
  let hi = knots.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (knots[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  const a = knots[lo]!;
  const b = knots[hi]!;
  return b.t === a.t ? b.m : a.m + ((t - a.t) / (b.t - a.t)) * (b.m - a.m);
}

/** Knots for a route driven continuously from `departureMs` using its provider profile. */
export function knotsFromProfile(
  departureMs: number,
  cumSeconds: number[],
  cumMeters: number[],
): Knot[] {
  return cumSeconds.map((s, i) => ({ t: departureMs + s * 1000, m: cumMeters[i] ?? 0 }));
}
