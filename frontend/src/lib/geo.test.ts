import {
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
