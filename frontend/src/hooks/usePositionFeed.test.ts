import { act, cleanup, renderHook } from '@testing-library/react';

import { usePositionFeed } from '@/hooks/usePositionFeed';
import type { CommandInput } from '@/hooks/useTripCommands';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';
import { trip as planned } from '@/test/fixtures';

const T0 = Date.UTC(2026, 11, 8, 13);
const MOVING = { moving: true, mps: 20, maxMeters: 1_000_000 };
const live: TripView = { ...planned, status: 'driving', clockMode: 'live' };
const simulated: TripView = { ...planned, status: 'driving', clockMode: 'simulated' };

type Success = (p: { coords: { latitude: number; longitude: number } }) => void;
type Failure = (e: { code: number; PERMISSION_DENIED: number }) => void;

/** A fake `navigator.geolocation`, installed before the hook module reads it. */
function fakeGps() {
  const gps = { success: null as Success | null, failure: null as Failure | null };
  const geolocation = {
    watchPosition: vi.fn((ok: Success, fail: Failure) => {
      gps.success = ok;
      gps.failure = fail;
      return 7;
    }),
    clearWatch: vi.fn(),
  };
  vi.stubGlobal('navigator', { ...navigator, geolocation });
  return { gps, geolocation };
}

async function loadFeed() {
  vi.resetModules();
  return import('@/hooks/usePositionFeed');
}

beforeEach(() => {
  localStorage.clear();
  useSimulatorStore.setState({ tripId: null, sim: null });
});

afterEach(() => {
  cleanup(); // unmount while the fake GPS is still installed
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('usePositionFeed: live trips (T086)', () => {
  it('watches the GPS and reports the latest fix every minute', async () => {
    const { gps, geolocation } = fakeGps();
    const { usePositionFeed, latestGpsFix, LIVE_EVERY_MS } = await loadFeed();
    vi.useFakeTimers();
    const send = vi.fn<(input: CommandInput) => void>();
    const { result, unmount } = renderHook(() => usePositionFeed(live, send, false));

    act(() => vi.advanceTimersByTime(LIVE_EVERY_MS));
    expect(send).not.toHaveBeenCalled(); // no fix yet

    act(() => gps.success!({ coords: { latitude: 32.7, longitude: -96.8 } }));
    expect(latestGpsFix()).toEqual([-96.8, 32.7]);
    act(() => vi.advanceTimersByTime(LIVE_EVERY_MS));
    expect(send).toHaveBeenCalledWith({ command: 'positions' });
    expect(result.current).toBeNull();

    unmount();
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
  });

  it('explains a denied permission, and a fix still on its way', async () => {
    const { gps } = fakeGps();
    const { usePositionFeed } = await loadFeed();
    const { result } = renderHook(() => usePositionFeed(live, vi.fn(), false));

    act(() => gps.failure!({ code: 1, PERMISSION_DENIED: 1 }));
    expect(result.current).toMatch(/Location access was denied/);
    act(() => gps.failure!({ code: 3, PERMISSION_DENIED: 1 }));
    expect(result.current).toBe('Waiting for a GPS position…');
    act(() => gps.success!({ coords: { latitude: 1, longitude: 2 } }));
    expect(result.current).toBeNull();
  });

  it('does not watch the GPS before the trip is on the road', async () => {
    const { geolocation } = fakeGps();
    const { usePositionFeed } = await loadFeed();
    renderHook(() => usePositionFeed({ ...live, status: 'planned' }, vi.fn(), false));
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
  });

  it('says so when the device has no location service', async () => {
    vi.stubGlobal('navigator', {});
    const { usePositionFeed } = await loadFeed();
    const { result } = renderHook(() => usePositionFeed(live, vi.fn(), false));
    expect(result.current).toMatch(/no location service/);
  });
});

describe('usePositionFeed: simulated trips (T086)', () => {
  // The module as the app loads it, so it shares the simulator store with this test.
  function setup(trip: TripView, pending = false) {
    vi.spyOn(performance, 'now').mockReturnValue(1_000_000);
    useSimulatorStore.getState().attach(trip.id, T0, 0, 0);
    const send = vi.fn<(input: CommandInput) => void>();
    const hook = renderHook(() => usePositionFeed(trip, send, pending));
    return { send, ...hook };
  }

  afterEach(() => vi.restoreAllMocks());

  it('reports each time the trip clock has moved 5 minutes on', async () => {
    const { send, result } = setup(simulated);
    expect(result.current).toBeNull();

    act(() => useSimulatorStore.getState().tick(4000, MOVING)); // 4 min of trip time
    expect(send).not.toHaveBeenCalled();
    act(() => useSimulatorStore.getState().tick(1000, MOVING)); // 5 min
    expect(send).toHaveBeenCalledWith({ command: 'positions' });
  });

  it('waits while a command is in flight', async () => {
    const { send } = setup(simulated, true);
    act(() => useSimulatorStore.getState().advanceHour(MOVING));
    expect(send).not.toHaveBeenCalled();
  });

  it("ignores another trip's simulator", async () => {
    const { send } = setup(simulated);
    act(() => {
      useSimulatorStore.getState().attach('other', T0, 0, 0);
      useSimulatorStore.getState().advanceHour(MOVING);
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('does not report a planned trip', async () => {
    const { send } = setup({ ...simulated, status: 'planned' });
    act(() => useSimulatorStore.getState().advanceHour(MOVING));
    expect(send).not.toHaveBeenCalled();
  });
});
