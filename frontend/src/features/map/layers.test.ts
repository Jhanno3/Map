import { buildLayers, shadowPosition, type StaticLayerInput } from '@/features/map/layers';
import { decodeHeatmap } from '@/lib/heatmap';
import { heatmapDto, rules, trip } from '@/test/fixtures';

const route = trip.routes.find((r) => r.isRecommended)!;
const base: StaticLayerInput = {
  trip,
  activeRoute: route,
  rules,
  selectedCheckpoint: null,
  onPickCheckpoint: () => {},
  heatmap: null,
  heatFrames: null,
};
const ids = (input: StaticLayerInput, timeMs: number, isLive: boolean) =>
  buildLayers(input, { timeMs, isLive }).map((l) => l.id);

describe('buildLayers', () => {
  it('draws routes, checkpoints, places and the real truck when live', () => {
    expect(ids(base, trip.departureMs, true)).toEqual([
      'routes-other',
      'route-active-casing',
      'route-active-risk',
      'checkpoints',
      'places',
      'place-labels',
      'truck-real',
    ]);
  });

  it('adds the shadow truck when the timeline is away from live', () => {
    expect(ids(base, trip.departureMs + 3_600_000, false)).toContain('truck-shadow');
  });

  it('puts the heatmap at the bottom only while the time has a frame', () => {
    const heatmap = decodeHeatmap(heatmapDto);
    const frames = Array.from({ length: 49 }, () => document.createElement('canvas'));
    const input = { ...base, heatmap, heatFrames: frames };
    expect(ids(input, heatmap.framesStartMs, true)[0]).toBe('heatmap');
    expect(ids(input, heatmap.framesStartMs + 60 * 3_600_000, true)).not.toContain('heatmap');
  });
});

describe('shadowPosition', () => {
  it('starts at the origin and ends at the destination', () => {
    expect(shadowPosition(route, trip.departureMs).mile).toBe(0);
    const end = shadowPosition(route, route.arrivalMs + 1);
    expect(end.mile).toBeCloseTo(route.totalMiles, 0);
    expect(end.position).toEqual(route.path.at(-1));
  });
});
