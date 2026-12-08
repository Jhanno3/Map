import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import { MapView } from '@/features/map/MapView';
import { useMapUiStore } from '@/state/mapUiStore';
import { useTimelineStore } from '@/state/timelineStore';
import { rules, trip } from '@/test/fixtures';

const setProps = vi.fn();

// MapLibre/deck.gl need WebGL: replace the map with plain elements and capture deck.gl layers.
vi.mock('react-map-gl/maplibre', () => ({
  Map: ({ children }: { children: ReactNode }) => <div data-testid="maplibre">{children}</div>,
  Popup: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
  useControl: () => ({ setProps }),
}));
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
});
