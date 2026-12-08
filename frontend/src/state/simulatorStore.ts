/**
 * The simulator of the current trip (FR-034), kept in localStorage so a reload continues the same
 * trip clock and truck position (FR-035). Only simulated trips use it.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  advance,
  catchUp,
  initialSim,
  type Motion,
  placeAt,
  type SimRate,
  type SimState,
  tick,
} from '@/lib/simulator';

interface SimulatorState {
  tripId: string | null;
  sim: SimState | null;
  /** Use the trip's simulator; a different trip starts a new one at `startMs`. */
  attach: (tripId: string, startMs: number, meters: number, notBeforeMs: number) => void;
  tick: (realMs: number, motion: Motion) => void;
  advanceHour: (motion: Motion) => void;
  setRate: (rate: SimRate) => void;
  setFrozen: (frozen: boolean) => void;
  setParked: (parked: boolean) => void;
  placeAt: (meters: number, maxMeters: number) => void;
  /** the truck jumps to where the server says it is (after a route switch, for example) */
  syncMeters: (meters: number) => void;
}

const update = (s: SimulatorState, fn: (sim: SimState) => SimState) =>
  s.sim ? { sim: fn(s.sim) } : {};

export const useSimulatorStore = create<SimulatorState>()(
  persist(
    (set) => ({
      tripId: null,
      sim: null,
      attach: (tripId, startMs, meters, notBeforeMs) =>
        set((s) => ({
          tripId,
          sim: catchUp(
            s.tripId === tripId && s.sim ? s.sim : initialSim(startMs, meters),
            notBeforeMs,
          ),
        })),
      tick: (realMs, motion) => set((s) => update(s, (sim) => tick(sim, realMs, motion))),
      advanceHour: (motion) => set((s) => update(s, (sim) => advance(sim, 3600, motion))),
      setRate: (rate) => set((s) => update(s, (sim) => ({ ...sim, rate }))),
      setFrozen: (frozen) => set((s) => update(s, (sim) => ({ ...sim, frozen }))),
      setParked: (parked) => set((s) => update(s, (sim) => ({ ...sim, parked }))),
      placeAt: (meters, maxMeters) =>
        set((s) => update(s, (sim) => placeAt(sim, meters, maxMeters))),
      syncMeters: (meters) => set((s) => update(s, (sim) => ({ ...sim, meters }))),
    }),
    {
      name: 'truck-routing.simulator',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ tripId: s.tripId, sim: s.sim }),
    },
  ),
);
