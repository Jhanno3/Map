import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';

import { ApiError } from '@/api/client';
import { getRiskRules } from '@/api/riskRules';
import { getHeatmap, getTrip, planTrip } from '@/api/trips';
import type { PlanTripRequest, TripDTO } from '@/api/types';
import { type DecodedHeatmap, decodeHeatmap } from '@/lib/heatmap';
import { mapTrip, type TripView } from '@/mappers/tripMapper';
import { useMapUiStore } from '@/state/mapUiStore';
import { useTimelineStore } from '@/state/timelineStore';

export const tripKey = (id: string) => ['trip', id] as const;

export function usePlanTrip(onPlanned: (tripId: string) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PlanTripRequest) => planTrip(body),
    onSuccess: (trip) => {
      queryClient.setQueryData(tripKey(trip.id), trip);
      useMapUiStore.getState().reset();
      useTimelineStore.getState().backToLive();
      onPlanned(trip.id);
    },
  });
}

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

/**
 * The trip as a view model. Seeded by usePlanTrip, fetched from GET /trips/{id} otherwise.
 * `onNotFound` runs when the server no longer has the trip (for example a stale saved id).
 */
export function useTrip(tripId: string | null, onNotFound?: () => void): TripView | null {
  const { data, error } = useQuery<TripDTO>({
    queryKey: tripKey(tripId ?? ''),
    queryFn: () => getTrip(tripId!),
    enabled: tripId !== null,
    staleTime: Infinity,
    retry: (failures, err) => !isNotFound(err) && failures < 2,
  });
  useEffect(() => {
    if (isNotFound(error)) onNotFound?.();
  }, [error, onNotFound]);
  return useMemo(() => (data ? mapTrip(data) : null), [data]);
}

export function useRiskRules() {
  return useQuery({ queryKey: ['risk-rules'], queryFn: getRiskRules, staleTime: Infinity });
}

const NO_HEATMAPS: DecodedHeatmap[] = [];

/**
 * The heatmap of every weather update of the trip, oldest first (T067, FR-023). Each update is
 * fetched once and kept; a new update only fetches its own. Updates without a heatmap are skipped.
 */
export function useHeatmaps(trip: TripView | null): DecodedHeatmap[] {
  const updates = trip?.weatherUpdates ?? [];
  const combine = useCallback((results: UseQueryResult<DecodedHeatmap | null>[]) => {
    const found = results.flatMap((r) => (r.data ? [r.data] : []));
    return found.length > 0 ? found : NO_HEATMAPS;
  }, []);
  return useQueries({
    queries: updates.map((u) => ({
      queryKey: ['heatmap', trip!.id, u.id],
      queryFn: async () => {
        const dto = await getHeatmap(trip!.id, u.id);
        return dto ? decodeHeatmap(dto, u.issuedMs) : null;
      },
      staleTime: Infinity,
    })),
    combine,
  });
}
