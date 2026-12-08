import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { sendTripCommand } from '@/api/trips';
import type { TripCommand, TripCommandBody } from '@/api/types';
import { type LngLat, METERS_PER_MILE, pointAtMeters } from '@/lib/geo';
import type { RouteView, TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';

import { tripKey } from './useTripQueries';
import { latestGpsFix } from './usePositionFeed';

export interface CommandInput {
  command: TripCommand;
  routeId?: string;
}

/** The route the truck drives: the selected one once started, else the recommended one. */
export function drivenRoute(trip: TripView): RouteView | null {
  const id = trip.selectedRouteId ?? trip.recommendation.routeId;
  return trip.routes.find((r) => r.id === id) ?? trip.routes[0] ?? null;
}

/** The trip's "now": the wall clock, or the simulator's clock for a simulated trip (R7). */
export function tripNowMs(trip: TripView): number {
  if (trip.clockMode === 'simulated') {
    const { tripId, sim } = useSimulatorStore.getState();
    if (tripId === trip.id && sim) return sim.simMs;
  }
  return Date.now();
}

/** Where the truck is now: the simulated truck, else the last GPS fix, if any. */
export function truckNow(trip: TripView): LngLat | null {
  if (trip.clockMode === 'simulated') {
    const { tripId, sim } = useSimulatorStore.getState();
    const route = drivenRoute(trip);
    if (tripId === trip.id && sim && route)
      return pointAtMeters(route.path, route.cumMeters, sim.meters);
    return null;
  }
  return latestGpsFix();
}

export function commandBody(trip: TripView, input: CommandInput): TripCommandBody {
  const at = new Date(tripNowMs(trip)).toISOString();
  const truck = truckNow(trip);
  return {
    observed_at: at,
    ...(truck ? { position: { lat: truck[1], lon: truck[0] } } : {}),
    ...(input.routeId ? { route_id: input.routeId } : {}),
  };
}

/**
 * The lifecycle commands (T084). Each answer is the whole trip, put straight into the trip query,
 * so every screen updates at once. One instance per caller keeps its own pending/error state.
 */
export function useTripCommands(trip: TripView | null) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ input, tripView }: { input: CommandInput; tripView: TripView }) =>
      sendTripCommand(tripView.id, input.command, commandBody(tripView, input)),
    onSuccess: (dto, { input }) => {
      queryClient.setQueryData(tripKey(dto.id), dto);
      // A start or a switch of route changes the road: the simulated truck takes the server's mile.
      if (input.command === 'start' || input.command === 'select-route') {
        useSimulatorStore.getState().syncMeters(dto.progress_miles * METERS_PER_MILE);
      }
    },
  });
  const { mutate } = mutation;
  const send = useCallback(
    (input: CommandInput) => {
      if (trip) mutate({ input, tripView: trip });
    },
    [trip, mutate],
  );
  return { send, pending: mutation.isPending, error: mutation.error };
}
