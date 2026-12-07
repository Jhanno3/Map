import { ApiError, request, USE_MOCK_API } from '@/api/client';
import type { HeatmapDTO, PlanTripRequest, TripDTO } from '@/api/types';

const mock = () => import('@/api/mock/mockApi');

export async function planTrip(body: PlanTripRequest): Promise<TripDTO> {
  if (USE_MOCK_API) return (await mock()).planTrip(body);
  return request<TripDTO>('/trips', { method: 'POST', body: JSON.stringify(body) });
}

export async function getTrip(tripId: string): Promise<TripDTO> {
  if (USE_MOCK_API) return (await mock()).getTrip(tripId);
  return request<TripDTO>(`/trips/${tripId}`);
}

/** The heatmap of one weather update, or null while the server has none for it yet. */
export async function getHeatmap(tripId: string, updateId: string): Promise<HeatmapDTO | null> {
  if (USE_MOCK_API) return (await mock()).getHeatmap(tripId, updateId);
  try {
    return await request<HeatmapDTO>(
      `/trips/${tripId}/heatmap?update=${encodeURIComponent(updateId)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
