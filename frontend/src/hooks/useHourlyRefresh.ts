import { useEffect, useRef } from 'react';

import type { TripView } from '@/mappers/tripMapper';

import { type CommandInput, tripNowMs } from './useTripCommands';

export const REFRESH_EVERY_MS = 60 * 60_000;
/** Real time between two attempts, so a weather outage is retried calmly, not in a burst. */
export const RETRY_AFTER_MS = 60_000;

/** True when a driving trip's latest weather update is an hour old (FR-025j, R9). */
export function refreshDue(trip: TripView, nowMs: number): boolean {
  return (
    trip.status === 'driving' &&
    trip.latestIssuedMs !== null &&
    nowMs - trip.latestIssuedMs >= REFRESH_EVERY_MS
  );
}

/**
 * Asks for a weather update every hour of trip time while Driving, and right away when the page
 * opens on a trip whose last update is older than that (T087). The server ignores a call made
 * less than 55 minutes after the previous update, so a second tab is harmless. A failed attempt
 * is tried again after RETRY_AFTER_MS of real time.
 */
export function useHourlyRefresh(
  trip: TripView | null,
  send: (input: CommandInput) => void,
  pending: boolean,
  checkEveryMs = 5000,
) {
  const lastAttemptMs = useRef(-Infinity);
  useEffect(() => {
    if (!trip || trip.status !== 'driving') return undefined;
    const check = () => {
      if (pending || !refreshDue(trip, tripNowMs(trip))) return;
      if (Date.now() - lastAttemptMs.current < RETRY_AFTER_MS) return;
      lastAttemptMs.current = Date.now();
      send({ command: 'refresh' });
    };
    check();
    const timer = window.setInterval(check, checkEveryMs);
    return () => window.clearInterval(timer);
  }, [trip, send, pending, checkEveryMs]);
}
