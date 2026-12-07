import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { getRiskRules } from '@/api/riskRules';
import { getHeatmap, getTrip, planTrip } from '@/api/trips';
import type { PlanTripRequest, TripDTO } from '@/api/types';
import { decodeHeatmap } from '@/lib/heatmap';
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

/** The trip as a view model. Seeded by usePlanTrip, fetched from GET /trips/{id} otherwise. */
export function useTrip(tripId: string | null): TripView | null {
  const { data } = useQuery<TripDTO>({
    queryKey: tripKey(tripId ?? ''),
    queryFn: () => getTrip(tripId!),
    enabled: tripId !== null,
    staleTime: Infinity,
  });
  return useMemo(() => (data ? mapTrip(data) : null), [data]);
}

export function useRiskRules() {
  return useQuery({ queryKey: ['risk-rules'], queryFn: getRiskRules, staleTime: Infinity });
}

export function useHeatmap(tripId: string | null, updateId: string | null) {
  return useQuery({
    queryKey: ['heatmap', tripId, updateId],
    queryFn: async () => decodeHeatmap(await getHeatmap(tripId!, updateId!)),
    enabled: Boolean(tripId && updateId),
    staleTime: Infinity,
  });
}
