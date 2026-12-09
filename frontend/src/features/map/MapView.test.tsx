import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import type * as ReactModule from 'react';
import type { ReactNode, Ref } from 'react';

import { MapView } from '@/features/map/MapView';
import { METERS_PER_MILE } from '@/lib/geo';
import { useMapUiStore } from '@/state/mapUiStore';
import { useSimulatorStore } from '@/state/simulatorStore';
import { useTimelineStore } from '@/state/timelineStore';
import { heatmapDto, rules, trip } from '@/test/fixtures';

const setProps = vi.fn();
const fitBounds = vi.fn();
const resize = vi.fn();
const getHeatmap = vi.fn();
vi.mock('@/api/trips', () => ({
  getTrip: vi.fn(),
  getHeatmap: (tripId: string, updateId: string) => getHeatmap(tripId, updateId),
  planTrip: vi.fn(),
}));

// MapLibre/deck.gl need WebGL: replace the map with plain elements and capture deck.gl layers.
vi.mock('react-map-gl/maplibre', async () => {
  const { useImperativeHandle } = await vi.importActual<typeof ReactModule>('react');
  return {
    Map: ({ children, ref }: { children: ReactNode; ref?: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ fitBounds, resize }));
      return <div data-testid="maplibre">{children}</div>;
    },
    Popup: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
    useControl: () => ({ setProps }),
    useMap: () => ({ current: undefined }),
  };
});
vi.mock('@deck.gl/mapbox', () => ({ MapboxOverlay: vi.fn() }));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
const route = trip.routes.find((r) => r.isRecommended)!;
const range = { startMs: trip.departureMs, endMs: route.arrivalMs };
type DrawnLayer = { id: string; props: Record<string, (...args: unknown[]) => unknown> };
const lastLayers = () =>
  setProps.mock.calls
    .map((c) => c[0] as { layers?: DrawnLayer[] })
    .filter((p) => p.layers)
    .at(-1)!.layers!;
const lastLayerIds = () => lastLayers().map((l) => l.id);
const layerProps = (id: string) => lastLayers().find((l) => l.id === id)!.props;

describe('MapView', () => {
  beforeEach(() => {
    setProps.mockClear();
    fitBounds.mockClear();
    resize.mockClear();
    getHeatmap.mockResolvedValue(null);
    useMapUiStore.setState({ viewedRouteId: null, selectedCheckpoint: null, showHeatmap: false });
    useTimelineStore.setState({ nowMs: trip.departureMs, selectedMs: null });
  });

  it('asks to plan a trip when there is none', () => {
    render(<MapView trip={null} activeRoute={null} rules={rules} range={null} />, { wrapper });
    expect(screen.getByText(/Plan a trip to see routes/)).toBeInTheDocument();
    expect(setProps).toHaveBeenLastCalledWith({ layers: [] });
  });

  it('draws the trip and redraws when the timeline moves, without re-rendering', () => {
    render(<MapView trip={trip} activeRoute={route} rules={rules} range={range} />, { wrapper });
    expect(lastLayerIds()).toContain('checkpoints');
    expect(lastLayerIds()).not.toContain('truck-shadow');

    useTimelineStore.getState().select(trip.departureMs + 3_600_000);
    expect(lastLayerIds()).toContain('truck-shadow');
  });

  it('opens a popup for the selected checkpoint', () => {
    useMapUiStore.setState({ selectedCheckpoint: 2 });
    render(<MapView trip={trip} activeRoute={route} rules={rules} range={range} />, { wrapper });
    expect(screen.getByRole('dialog')).toHaveTextContent(`Mile ${route.checkpoints[2]!.mile}`);
  });

  it('opens a popup on hover and falls back to the clicked checkpoint when the pointer leaves', () => {
    useMapUiStore.setState({ selectedCheckpoint: 1 });
    render(<MapView trip={trip} activeRoute={route} rules={rules} range={range} />, { wrapper });
    const hover = layerProps('checkpoints').onHover!;

    act(() => void hover({ object: route.checkpoints[4], picked: true }));
    expect(screen.getByRole('dialog')).toHaveTextContent(`Mile ${route.checkpoints[4]!.mile}`);

    act(() => void hover({ object: undefined, picked: false }));
    expect(screen.getByRole('dialog')).toHaveTextContent(`Mile ${route.checkpoints[1]!.mile}`);
  });

  it('views a route clicked on the map (map -> list sync)', () => {
    const other = trip.routes.find((r) => !r.isRecommended)!;
    render(<MapView trip={trip} activeRoute={route} rules={rules} range={range} />, { wrapper });
    act(() => void layerProps('routes-other').onClick!({ object: other }));
    expect(useMapUiStore.getState().viewedRouteId).toBe(other.id);
  });

  it('steps through all 49 hours with no network request and no re-render (SC-003)', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    let renders = 0;
    const Counted = (props: Parameters<typeof MapView>[0]) => {
      renders += 1;
      return <MapView {...props} />;
    };
    render(<Counted trip={trip} activeRoute={route} rules={rules} range={range} />, { wrapper });
    const before = { renders, draws: setProps.mock.calls.length };

    for (let h = 0; h < 49; h++) {
      act(() => useTimelineStore.getState().select(trip.departureMs + h * 3_600_000));
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(renders).toBe(before.renders);
    expect(setProps.mock.calls.length - before.draws).toBe(49); // one deck.gl update per step
    fetchSpy.mockRestore();
  });

  it('frames the routes, not the whole heatmap region around them', async () => {
    getHeatmap.mockResolvedValue(heatmapDto);
    render(<MapView trip={trip} activeRoute={route} rules={rules} range={range} />, { wrapper });
    await waitFor(() => expect(getHeatmap).toHaveBeenCalled());
    await waitFor(() => expect(fitBounds).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 400));
    const lngs = trip.routes.flatMap((r) => r.path.map((p) => p[0]));
    const lats = trip.routes.flatMap((r) => r.path.map((p) => p[1]));
    const [[sw, ne]] = fitBounds.mock.lastCall! as [[number, number][]];
    expect(sw).toEqual([Math.min(...lngs), Math.min(...lats)]);
    expect(ne).toEqual([Math.max(...lngs), Math.max(...lats)]);
  });

  it('puts the truck where the simulator has it, for a simulated trip on the road', () => {
    const simulated = { ...trip, clockMode: 'simulated' as const, status: 'driving' as const };
    useSimulatorStore.getState().attach(simulated.id, trip.departureMs, 0, 0);
    useSimulatorStore.getState().placeAt(42 * METERS_PER_MILE, Infinity);
    render(<MapView trip={simulated} activeRoute={route} rules={rules} range={range} />, {
      wrapper,
    });
    const [label] = layerProps('truck-real').data as unknown as { text: string }[];
    expect(label!.text).toBe('Truck · mi 42');

    act(() => useSimulatorStore.getState().placeAt(43 * METERS_PER_MILE, Infinity));
    const [moved] = layerProps('truck-real').data as unknown as { text: string }[];
    expect(moved!.text).toBe('Truck · mi 43');
    useSimulatorStore.setState({ tripId: null, sim: null });
  });

  it('frames the trip clear of the floating controls, after the planner slides away', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('768px') }));
    const { rerender } = render(
      <MapView trip={trip} activeRoute={route} rules={rules} range={range} />,
      { wrapper },
    );
    await waitFor(() => expect(fitBounds).toHaveBeenCalled());
    expect(fitBounds.mock.lastCall![1]).toMatchObject({ padding: { left: 32 } });

    rerender(
      <MapView trip={trip} activeRoute={route} rules={rules} range={range} controlsFloating />,
    );
    await waitFor(() =>
      expect(fitBounds.mock.lastCall![1]).toMatchObject({ padding: { left: 372 } }),
    );
    expect(resize).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does not re-frame the map when only the trip data changes (a position report)', async () => {
    const { rerender } = render(
      <MapView trip={trip} activeRoute={route} rules={rules} range={range} />,
      { wrapper },
    );
    await waitFor(() => expect(fitBounds).toHaveBeenCalledTimes(1));
    rerender(
      <MapView
        trip={{ ...trip, progressMiles: 5 }}
        activeRoute={route}
        rules={rules}
        range={range}
      />,
    );
    await new Promise((r) => setTimeout(r, 400));
    expect(fitBounds).toHaveBeenCalledTimes(1);
  });
});
