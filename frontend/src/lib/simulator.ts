/**
 * The simulated-position mode (FR-034): a trip clock that runs faster than real time and a truck
 * that drives along the route, so a demo can show auto-pause, resume and hourly updates in
 * minutes. Pure functions; `simulatorStore` keeps the state and the hooks drive it.
 */
import type { TripStatus } from '@/api/types';

/** Simulated seconds per real second. */
export const SIM_RATES = [1, 60, 300] as const;
export type SimRate = (typeof SIM_RATES)[number];

/**
 * How far past the real clock the trip clock may run: weather forecasts (Open-Meteo) reach about
 * 16 days ahead, and a later trip time could not get any weather at all.
 */
export const SIM_AHEAD_LIMIT_MS = 14 * 24 * 3_600_000;

export interface SimState {
  /** the trip clock */
  simMs: number;
  /** where the truck is along the route being driven */
  meters: number;
  rate: SimRate;
  /** true = the clock is stopped */
  frozen: boolean;
  /** true = the truck stays where it is even while the trip is driving (to show auto-pause) */
  parked: boolean;
  /** the clock reached its limit (see SIM_AHEAD_LIMIT_MS) on the last move */
  atLimit?: boolean;
}

export interface Motion {
  /** the truck moves (driving, or auto-paused and not parked: moving off resumes it) */
  moving: boolean;
  /** average speed along the route, meters per second */
  mps: number;
  /** the route's end: the truck stops there */
  maxMeters: number;
  /** the latest trip time the clock may reach (see SIM_AHEAD_LIMIT_MS); no limit when absent */
  maxSimMs?: number;
}

export function initialSim(simMs: number, meters = 0): SimState {
  return { simMs, meters, rate: 60, frozen: false, parked: false };
}

/** Does the truck move? Never before the start, after the end, while blocked or manually paused. */
export function truckMoves(
  status: TripStatus,
  lastPauseTrigger: 'manual' | 'auto' | null,
  parked: boolean,
): boolean {
  if (parked) return false;
  if (status === 'driving') return true;
  return status === 'paused' && lastPauseTrigger === 'auto';
}

/** `requested` seconds of trip time pass (fewer at the clock's limit): the clock moves, and the truck too if it is moving. */
export function advance(state: SimState, requested: number, motion: Motion): SimState {
  const room = ((motion.maxSimMs ?? Infinity) - state.simMs) / 1000;
  const simSeconds = Math.min(requested, room);
  if (simSeconds <= 0) return requested > 0 && !state.atLimit ? { ...state, atLimit: true } : state;
  const meters = motion.moving
    ? Math.min(motion.maxMeters, state.meters + simSeconds * motion.mps)
    : state.meters;
  return {
    ...state,
    simMs: state.simMs + simSeconds * 1000,
    meters,
    atLimit: simSeconds < requested,
  };
}

/** A real-time tick: `realMs` of wall clock become `realMs × rate` of trip time. */
export function tick(state: SimState, realMs: number, motion: Motion): SimState {
  if (state.frozen) return state;
  return advance(state, (realMs / 1000) * state.rate, motion);
}

/** Drag the truck to a point of the route: it parks there. */
export function placeAt(state: SimState, meters: number, maxMeters: number): SimState {
  return { ...state, meters: Math.min(maxMeters, Math.max(0, meters)), parked: true };
}

/** The clock never goes back: a restored state starts at least at what the server last saw. */
export function catchUp(state: SimState, notBeforeMs: number): SimState {
  return state.simMs >= notBeforeMs ? state : { ...state, simMs: notBeforeMs };
}
