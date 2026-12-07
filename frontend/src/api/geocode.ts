import { request, USE_MOCK_API } from '@/api/client';
import type { GeocodeResultDTO, LocationDTO } from '@/api/types';

export async function geocode(query: string): Promise<LocationDTO[]> {
  if (USE_MOCK_API) return (await import('@/api/mock/mockApi')).geocode(query);
  const data = await request<GeocodeResultDTO>(`/geocode?q=${encodeURIComponent(query)}`);
  return data.results;
}
