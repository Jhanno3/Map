import { useEffect } from 'react';

import { METERS_PER_MILE } from '@/lib/geo';
import { type Motion, SIM_AHEAD_LIMIT_MS, truckMoves } from '@/lib/simulator';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';
import { useTimelineStore } from '@/state/timelineStore';

import { drivenRoute } from './useTripCommands';

const SIM_TICK_MS = 250;

/** How the simulated truck moves right now, from the trip's status and the route it drives. */
export function simMotion(trip: TripView, parked: boolean): Motion {
  const route = drivenRoute(trip);
  const total = route?.cumMeters.at(-1) ?? 0;
  const seconds = route?.travelSeconds ?? 0;
  return {
    moving: truckMoves(trip.status, trip.pauses.at(-1)?.trigger ?? null, parked),
    mps: seconds > 0 ? total / seconds : 0,
    maxMeters: total,
    maxSimMs: Date.now() + SIM_AHEAD_LIMIT_MS,
  };
}

/** The latest time the server has seen for this trip: the simulator never starts before it. */
function lastSeenMs(trip: TripView): number {
  const times = [trip.startMs, trip.latestIssuedMs ?? 0];
  for (const p of trip.pauses) times.push(p.startMs, p.endMs ?? 0);
  return Math.max(...times);
}

/**
 * Moves the timeline's live point forward (FR-025a): with the wall clock every second, or for a
 * simulated trip with the simulator's clock, which also drives the simulated truck (FR-034).
 */
export function useLiveClock(trip: TripView | null, intervalMs = 1000) {
  const simulated = trip?.clockMode === 'simulated';

  useEffect(() => {
    if (simulated) return undefined;
    const id = window.setInterval(() => useTimelineStore.getState().setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [simulated, intervalMs]);

  useEffect(() => {
    if (!trip || !simulated) return undefined;
    const store = useSimulatorStore.getState();
    store.attach(trip.id, trip.startMs, trip.progressMiles * METERS_PER_MILE, lastSeenMs(trip));
    useTimelineStore.getState().setNow(useSimulatorStore.getState().sim!.simMs);
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const { sim, tick } = useSimulatorStore.getState();
      if (!sim) return;
      tick(now - last, simMotion(trip, sim.parked));
      last = now;
      useTimelineStore.getState().setNow(useSimulatorStore.getState().sim!.simMs);
    }, SIM_TICK_MS);
    return () => window.clearInterval(id);
  }, [trip, simulated]);
}
