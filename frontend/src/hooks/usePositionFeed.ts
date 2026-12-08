import { useEffect, useState } from 'react';

import type { LngLat } from '@/lib/geo';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';

import type { CommandInput } from './useTripCommands';

/** Live trips report every 60 s (R8); simulated ones every 5 min of trip time. */
export const LIVE_EVERY_MS = 60_000;
export const SIM_EVERY_MS = 5 * 60_000;
const SIM_MIN_GAP_REAL_MS = 1000;

let gpsFix: LngLat | null = null;
const hasGps = typeof navigator !== 'undefined' && 'geolocation' in navigator;
export const latestGpsFix = () => gpsFix;

const reporting = (trip: TripView | null) =>
  trip !== null && (trip.status === 'driving' || trip.status === 'paused');

/**
 * Sends the truck's position to the server while Driving or Paused (T086): from device GPS on a
 * live trip, from the simulator on a simulated one. Returns a message when GPS cannot be used;
 * the trip then still works, but auto-pause cannot happen (spec edge case).
 */
export function usePositionFeed(
  trip: TripView | null,
  send: (input: CommandInput) => void,
  pending: boolean,
): string | null {
  const [gpsError, setGpsError] = useState<string | null>(null);
  const live = trip?.clockMode === 'live';
  const active = reporting(trip);

  // Live: watch the GPS while the trip is on the road, and report once a minute.
  useEffect(() => {
    if (!live || !active || !hasGps) return undefined;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        gpsFix = [p.coords.longitude, p.coords.latitude];
        setGpsError(null);
      },
      (error) =>
        setGpsError(
          error.code === error.PERMISSION_DENIED
            ? 'Location access was denied: positions are not sent and auto-pause is off.'
            : 'Waiting for a GPS position…',
        ),
      { enableHighAccuracy: true, maximumAge: 30_000 },
    );
    const timer = window.setInterval(() => {
      if (gpsFix) send({ command: 'positions' });
    }, LIVE_EVERY_MS);
    return () => {
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
    };
  }, [live, active, send]);

  // Simulated: report each time the trip clock has moved 5 minutes on.
  useEffect(() => {
    if (live || !active || !trip) return undefined;
    let lastSim = useSimulatorStore.getState().sim?.simMs ?? 0;
    let lastReal = 0;
    return useSimulatorStore.subscribe(({ sim, tripId }) => {
      if (!sim || tripId !== trip.id || pending) return;
      const now = performance.now();
      if (sim.simMs - lastSim >= SIM_EVERY_MS && now - lastReal >= SIM_MIN_GAP_REAL_MS) {
        lastSim = sim.simMs;
        lastReal = now;
        send({ command: 'positions' });
      }
    });
  }, [live, active, trip, send, pending]);

  if (!live) return null;
  return hasGps ? gpsError : 'This device has no location service: auto-pause is off.';
}
