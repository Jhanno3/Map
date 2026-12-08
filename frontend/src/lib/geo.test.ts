import {
  headingAt,
  boundsOf,
  cumulativeMeters,
  haversineMeters,
  type LngLat,
  METERS_PER_MILE,
  pointAtMeters,
  slicePath,
} from '@/lib/geo';

const DALLAS: LngLat = [-96.797, 32.7767];
const DENVER: LngLat = [-104.9903, 39.7392];

describe('geo', () => {
  it('measures Dallas to Denver at about 663 miles in a straight line', () => {
    expect(haversineMeters(DALLAS, DENVER) / METERS_PER_MILE).toBeCloseTo(663, -1);
  });

  it('builds cumulative distances and can scale them to a known total', () => {
    const path: LngLat[] = [DALLAS, [-100, 35], DENVER];
    const cum = cumulativeMeters(path);
    expect(cum[0]).toBe(0);
    expect(cum[2]).toBeGreaterThan(cum[1]!);
    expect(cumulativeMeters(path, 1000).at(-1)).toBeCloseTo(1000);
  });

  it('interpolates and clamps points along a path', () => {
    const path: LngLat[] = [
      [0, 0],
      [10, 0],
    ];
    const cum = [0, 100];
    expect(pointAtMeters(path, cum, 50)).toEqual([5, 0]);
    expect(pointAtMeters(path, cum, -5)).toEqual([0, 0]);
    expect(pointAtMeters(path, cum, 500)).toEqual([10, 0]);
    expect(() => pointAtMeters([], [], 1)).toThrow();
  });

  it('slices a path between two distances with interpolated ends', () => {
    const path: LngLat[] = [
      [0, 0],
      [10, 0],
      [20, 0],
    ];
    expect(slicePath(path, [0, 100, 200], 50, 150)).toEqual([
      [5, 0],
      [10, 0],
      [15, 0],
    ]);
  });

  it('computes the bounds of several paths', () => {
    expect(boundsOf([[DALLAS], [DENVER]])).toEqual([
      [DENVER[0], DALLAS[1]],
      [DALLAS[0], DENVER[1]],
    ]);
  });
});

describe('headingAt (the truck icon faces the road)', () => {
  const along = (path: [number, number][]) => ({ path, cum: cumulativeMeters(path) });

  it('points north, east, south and west along straight roads', () => {
    const north = along([
      [-97, 32],
      [-97, 33],
    ]);
    expect(headingAt(north.path, north.cum, 50_000)).toBeCloseTo(0, 5);
    const east = along([
      [-97, 32],
      [-96, 32],
    ]);
    expect(headingAt(east.path, east.cum, 50_000)).toBeCloseTo(90, 5);
    const south = along([
      [-97, 33],
      [-97, 32],
    ]);
    expect(headingAt(south.path, south.cum, 50_000)).toBeCloseTo(180, 5);
    const west = along([
      [-96, 32],
      [-97, 32],
    ]);
    expect(headingAt(west.path, west.cum, 50_000)).toBeCloseTo(270, 5);
  });

  it('follows a turn, and looks ahead from the start and back from the end', () => {
    const corner = along([
      [-97, 32],
      [-97, 33],
      [-96, 33],
    ]);
    const total = corner.cum.at(-1)!;
    expect(headingAt(corner.path, corner.cum, 0)).toBeCloseTo(0, 0);
    expect(headingAt(corner.path, corner.cum, total)).toBeCloseTo(90, 0);
  });

  it('is north for a road that goes nowhere', () => {
    const still = along([
      [-97, 32],
      [-97, 32],
    ]);
    expect(headingAt(still.path, still.cum, 0)).toBe(0);
  });
});
