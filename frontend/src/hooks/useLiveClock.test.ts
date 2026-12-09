import { renderHook } from '@testing-library/react';

import { simMotion, useLiveClock } from '@/hooks/useLiveClock';
import { drivenRoute } from '@/hooks/useTripCommands';
import { METERS_PER_MILE } from '@/lib/geo';
import { SIM_AHEAD_LIMIT_MS } from '@/lib/simulator';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';
import { useTimelineStore } from '@/state/timelineStore';
import { trip as planned } from '@/test/fixtures';

const T0 = Date.UTC(2026, 11, 8, 13);
const simulated: TripView = {
  ...planned,
  clockMode: 'simulated',
  status: 'driving',
  startMs: T0,
  latestIssuedMs: T0,
  pauses: [],
  progressMiles: 3,
};

beforeEach(() => {
  localStorage.clear();
  useSimulatorStore.setState({ tripId: null, sim: null });
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('simMotion', () => {
  it("moves a driving truck at the route's average speed, up to its end", () => {
    const route = drivenRoute(simulated)!;
    const total = route.cumMeters.at(-1)!;
    expect(simMotion(simulated, false)).toEqual({
      moving: true,
      mps: total / route.travelSeconds,
      maxMeters: total,
      maxSimMs: expect.any(Number) as number,
    });
    expect(simMotion(simulated, true).moving).toBe(false);
  });

  it('keeps the truck still while manually paused, not while auto-paused', () => {
    const pause = { startMs: T0, endMs: null, position: [0, 0] as [number, number] };
    const paused = { ...simulated, status: 'paused' as const };
    expect(simMotion({ ...paused, pauses: [{ ...pause, trigger: 'manual' }] }, false).moving).toBe(
      false,
    );
    expect(simMotion({ ...paused, pauses: [{ ...pause, trigger: 'auto' }] }, false).moving).toBe(
      true,
    );
  });

  it('lets the clock run at most two weeks past the real time (weather forecasts end there)', () => {
    const before = Date.now();
    const limit = simMotion(simulated, false).maxSimMs!;
    expect(limit - before).toBeGreaterThanOrEqual(SIM_AHEAD_LIMIT_MS);
    expect(limit - Date.now()).toBeLessThanOrEqual(SIM_AHEAD_LIMIT_MS);
  });

  it('does not move without a route', () => {
    expect(simMotion({ ...simulated, routes: [] }, false)).toEqual({
      moving: true,
      mps: 0,
      maxMeters: 0,
      maxSimMs: expect.any(Number) as number,
    });
  });
});

describe('useLiveClock', () => {
  it('moves the live point with the wall clock for a live trip', () => {
    vi.setSystemTime(T0);
    renderHook(() => useLiveClock({ ...planned, clockMode: 'live' }, 1000));
    vi.advanceTimersByTime(1000);
    expect(useTimelineStore.getState().nowMs).toBe(T0 + 1000);
  });

  it("runs the simulator for a simulated trip, starting where the server's trip is", () => {
    const later = T0 + 3_600_000;
    const trip = {
      ...simulated,
      pauses: [
        {
          startMs: T0,
          endMs: later,
          trigger: 'manual' as const,
          position: [0, 0] as [number, number],
        },
      ],
    };
    const { unmount } = renderHook(() => useLiveClock(trip));

    const sim = useSimulatorStore.getState().sim!;
    expect(useSimulatorStore.getState().tripId).toBe(trip.id);
    expect(sim.simMs).toBe(later); // never before the last time the server saw
    expect(sim.meters).toBeCloseTo(3 * METERS_PER_MILE);
    expect(useTimelineStore.getState().nowMs).toBe(later);

    vi.advanceTimersByTime(1000); // 1 s real at 60× → about a minute of trip time
    const after = useSimulatorStore.getState().sim!;
    expect(after.simMs).toBeGreaterThan(later);
    expect(after.meters).toBeGreaterThan(sim.meters);
    expect(useTimelineStore.getState().nowMs).toBe(after.simMs);

    unmount();
    vi.advanceTimersByTime(1000);
    expect(useSimulatorStore.getState().sim!.simMs).toBe(after.simMs);
  });

  it('skips a tick when the simulator is gone', () => {
    renderHook(() => useLiveClock(simulated));
    useSimulatorStore.setState({ sim: null });
    vi.advanceTimersByTime(1000);
    expect(useSimulatorStore.getState().sim).toBeNull();
  });

  it('does nothing without a trip', () => {
    renderHook(() => useLiveClock(null));
    vi.advanceTimersByTime(1000);
    expect(useSimulatorStore.getState().sim).toBeNull();
  });
});
