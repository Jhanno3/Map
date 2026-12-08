/** Geometry helpers. Positions are [lon, lat] (deck.gl / GeoJSON order). */
export type LngLat = [number, number];

const EARTH_RADIUS_M = 6_371_008.8;
export const METERS_PER_MILE = 1609.344;

const toRad = (deg: number) => (deg * Math.PI) / 180;

export function haversineMeters(a: LngLat, b: LngLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Cumulative distance at each vertex, optionally scaled so the last value equals `totalMeters`. */
export function cumulativeMeters(path: LngLat[], totalMeters?: number): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1]! + haversineMeters(path[i - 1]!, path[i]!));
  }
  const last = cum[cum.length - 1]!;
  if (totalMeters === undefined || last === 0) return cum;
  const k = totalMeters / last;
  return cum.map((m) => m * k);
}

/** Index i such that cum[i] <= m <= cum[i + 1] (binary search, clamped). */
function segmentIndex(cum: number[], m: number): number {
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid]! <= m) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function pointAtMeters(path: LngLat[], cum: number[], meters: number): LngLat {
  if (path.length === 0) throw new Error('pointAtMeters: empty path');
  const total = cum[cum.length - 1]!;
  if (meters <= 0 || path.length === 1) return path[0]!;
  if (meters >= total) return path[path.length - 1]!;
  const i = segmentIndex(cum, meters);
  const a = path[i]!;
  const b = path[i + 1]!;
  const span = cum[i + 1]! - cum[i]!;
  const k = span === 0 ? 0 : (meters - cum[i]!) / span;
  return [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
}

const mercatorY = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));

/**
 * Which way the road points at `meters`, in degrees clockwise from north, as drawn on the
 * (Web Mercator) map. Looks `lookMeters` behind and ahead so small kinks don't flip the truck.
 */
export function headingAt(path: LngLat[], cum: number[], meters: number, lookMeters = 400): number {
  const total = cum.at(-1) ?? 0;
  const from = Math.max(0, Math.min(meters - lookMeters, total - 2 * lookMeters));
  const to = Math.min(total, Math.max(meters + lookMeters, 2 * lookMeters));
  const [lon1, lat1] = pointAtMeters(path, cum, from);
  const [lon2, lat2] = pointAtMeters(path, cum, to);
  const dx = ((lon2 - lon1) * Math.PI) / 180;
  const dy = mercatorY(lat2) - mercatorY(lat1);
  if (dx === 0 && dy === 0) return 0;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** The part of `path` between two distances, with interpolated end points. */
export function slicePath(path: LngLat[], cum: number[], from: number, to: number): LngLat[] {
  const start = pointAtMeters(path, cum, from);
  const end = pointAtMeters(path, cum, to);
  const inner = path.filter((_, i) => cum[i]! > from && cum[i]! < to);
  return [start, ...inner, end];
}

export function boundsOf(paths: LngLat[][]): [LngLat, LngLat] {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const path of paths) {
    for (const [lon, lat] of path) {
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  }
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}
