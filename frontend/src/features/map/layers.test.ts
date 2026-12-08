import type { Layer, PickingInfo } from '@deck.gl/core';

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
  onHoverCheckpoint: () => {},
  onPickRoute: () => {},
  heatmaps: [],
};
const ids = (input: StaticLayerInput, timeMs: number, isLive: boolean) =>
  buildLayers(input, { timeMs, isLive }).map((l) => l.id);

describe('buildLayers', () => {
  it('draws routes, checkpoints, places and the real truck when live', () => {
    expect(ids(base, trip.departureMs, true)).toEqual([
      'routes-offered',
      'routes-other',
      'route-active-casing',
      'route-active-risk',
      'checkpoints-changed',
      'checkpoints',
      'places',
      'place-labels',
      'truck-icon',
      'truck-real',
    ]);
  });

  it('labels the simulated truck where the simulator has it (FR-034)', () => {
    const driving = { ...base, trip: { ...trip, status: 'driving' as const } };
    const layers = buildLayers(driving, {
      timeMs: trip.departureMs,
      isLive: true,
      truck: { position: [-100, 35], mile: 123.4, heading: 30 },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [label] = (layers.find((l) => l.id === 'truck-real')!.props as any).data;
    expect(label).toEqual({ position: [-100, 35], text: 'Truck · mi 123' });
  });

  it('says the truck is waiting before the trip starts', () => {
    const layers = buildLayers(base, { timeMs: trip.departureMs, isLive: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [label] = (layers.find((l) => l.id === 'truck-real')!.props as any).data;
    expect(label.text).toBe('Truck · waiting to start');
  });

  it('draws a truck icon lying on the map and facing the road', () => {
    const truck = { position: [-100, 35] as [number, number], mile: 12, heading: 30 };
    const layer = buildLayers(base, { timeMs: trip.departureMs, isLive: true, truck }).find(
      (l) => l.id === 'truck-icon',
    )!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const props = layer.props as any;
    expect(props.data).toEqual([truck]);
    expect(props.getPosition(truck)).toEqual([-100, 35]);
    expect(props.getAngle(truck)).toBe(-30); // deck.gl turns counter-clockwise
    expect(props.getIcon(truck).url).toMatch(/^data:image\/svg\+xml/);
    expect(props.billboard).toBe(false);
  });

  it('puts the truck on the server position, facing north, without a marker', () => {
    const layer = buildLayers(base, { timeMs: trip.departureMs, isLive: true }).find(
      (l) => l.id === 'truck-icon',
    )!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((layer.props as any).data).toEqual([
      { position: trip.truckPosition, mile: trip.progressMiles, heading: 0 },
    ]);
  });

  it('rings the checkpoints whose level changed (FR-025j)', () => {
    const changed = {
      ...route,
      checkpoints: route.checkpoints.map((c, i) => ({ ...c, changed: i === 2 })),
    };
    const layer = buildLayers(
      { ...base, activeRoute: changed },
      { timeMs: trip.departureMs, isLive: true },
    ).find((l) => l.id === 'checkpoints-changed')!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const props = layer.props as any;
    expect(props.data.map((c: { index: number }) => c.index)).toEqual([2]);
    expect(props.getPosition(props.data[0])).toEqual(changed.checkpoints[2]!.position);
  });

  it('draws offered alternatives dotted and pickable (FR-032)', () => {
    let picked = '';
    const alternative = { ...trip.routes[1]!, id: 'alt-1', generation: 1 };
    const layer = buildLayers(
      {
        ...base,
        trip: { ...trip, alternatives: [alternative] },
        onPickRoute: (id) => (picked = id),
      },
      { timeMs: trip.departureMs, isLive: true },
    ).find((l) => l.id === 'routes-offered')!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const props = layer.props as any;
    expect(props.data).toEqual([alternative]);
    expect(props.getPath(alternative)).toBe(alternative.path);
    props.onClick({ object: alternative });
    expect(picked).toBe('alt-1');
  });

  it('adds the shadow truck when the timeline is away from live', () => {
    expect(ids(base, trip.departureMs + 3_600_000, false)).toContain('truck-shadow');
  });

  it('puts the heatmap at the bottom only while the time has a frame', () => {
    const heatmap = decodeHeatmap(heatmapDto, Date.parse(heatmapDto.frames_start));
    const frames = Array.from({ length: 49 }, () => document.createElement('canvas'));
    const input = { ...base, heatmaps: [{ issuedMs: heatmap.issuedMs, heatmap, frames }] };
    expect(ids(input, heatmap.framesStartMs, true)[0]).toBe('heatmap');
    expect(ids(input, heatmap.framesStartMs + 60 * 3_600_000, true)).not.toContain('heatmap');
  });

  it('shows the frame of the update that was current at the chosen time (FR-023)', () => {
    const hour = 3_600_000;
    const first = decodeHeatmap(heatmapDto, Date.parse(heatmapDto.frames_start));
    const later = {
      ...first,
      issuedMs: first.issuedMs + 3 * hour,
      framesStartMs: first.framesStartMs + 3 * hour,
    };
    const canvases = () => Array.from({ length: 49 }, () => document.createElement('canvas'));
    const a = canvases();
    const b = canvases();
    const input = {
      ...base,
      heatmaps: [
        { issuedMs: first.issuedMs, heatmap: first, frames: a },
        { issuedMs: later.issuedMs, heatmap: later, frames: b },
      ],
    };
    const image = (timeMs: number) =>
      (buildLayers(input, { timeMs, isLive: false })[0]!.props as unknown as { image: unknown })
        .image;
    expect(image(first.framesStartMs + 1 * hour)).toBe(a[1]); // before the later update
    expect(image(first.framesStartMs + 4 * hour)).toBe(b[1]); // later update, its hour 1
  });
});

describe('route and checkpoint layers (US2)', () => {
  const layer = (input: StaticLayerInput, id: string) =>
    buildLayers(input, { timeMs: trip.departureMs, isLive: true }).find((l) => l.id === id)!;
  // deck.gl accessors and handlers are plain functions on the layer props.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props = (l: Layer) => l.props as any;
  const pick = (object: unknown) => ({ object, picked: object !== undefined }) as PickingInfo;
  const other = trip.routes.find((r) => !r.isRecommended)!;

  it('keeps the recommended route brighter, wider and on top while another is viewed', () => {
    const viewingOther = { ...base, activeRoute: other };
    const p = props(layer(viewingOther, 'routes-other'));
    const data = p.data as typeof trip.routes;
    expect(data.at(-1)!.isRecommended).toBe(true);
    expect(p.getWidth(route)).toBeGreaterThan(p.getWidth(data[0]));
    expect(p.getColor(route)[3]).toBeGreaterThan(p.getColor(data[0])[3]);
  });

  it('dashes routes that cannot be recommended and keeps the others solid', () => {
    const blocked = { ...other, eligible: false };
    const p = props(layer(base, 'routes-other'));
    expect(p.getDashArray(blocked)).toEqual([2.5, 2]);
    expect(p.getDashArray({ ...other, eligible: true })).toEqual([0, 0]);

    const viewingBlocked = {
      ...base,
      trip: { ...trip, routes: [route, blocked] },
      activeRoute: blocked,
    };
    expect(props(layer(viewingBlocked, 'route-active-risk')).getDashArray).toEqual([2.5, 2]);
    expect(props(layer(base, 'route-active-risk')).getDashArray).toEqual([0, 0]);
  });

  it('selects a route clicked on the map', () => {
    const onPickRoute = vi.fn();
    props(layer({ ...base, onPickRoute }, 'routes-other')).onClick(pick(other));
    expect(onPickRoute).toHaveBeenCalledWith(other.id);
  });

  it('reports the hovered checkpoint and when the pointer leaves it', () => {
    const onHoverCheckpoint = vi.fn();
    const p = props(layer({ ...base, onHoverCheckpoint }, 'checkpoints'));
    p.onHover(pick(route.checkpoints[3]));
    p.onHover(pick(undefined));
    expect(onHoverCheckpoint.mock.calls).toEqual([[3], [null]]);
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
