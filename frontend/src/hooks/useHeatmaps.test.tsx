import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import { useHeatmaps } from '@/hooks/useTripQueries';
import { mapTrip } from '@/mappers/tripMapper';
import { heatmapDto, tripDto } from '@/test/fixtures';

const getHeatmap = vi.fn();
vi.mock('@/api/trips', () => ({
  getTrip: vi.fn(),
  getHeatmap: (tripId: string, updateId: string) => getHeatmap(tripId, updateId),
  planTrip: vi.fn(),
}));

const HOUR = 3_600_000;
const first = tripDto.weather_updates[0]!;
const later = {
  ...first,
  id: 'update-later',
  issued_at: new Date(Date.parse(first.issued_at) + 2 * HOUR).toISOString(),
  reason: 'hourly' as const,
};
const tripWith = (updates: (typeof first)[]) => mapTrip({ ...tripDto, weather_updates: updates });

function makeWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

afterEach(() => getHeatmap.mockReset());

describe('useHeatmaps (T067, FR-023)', () => {
  it('has nothing without a trip', () => {
    const { result } = renderHook(() => useHeatmaps(null), { wrapper: makeWrapper() });
    expect(result.current).toEqual([]);
    expect(getHeatmap).not.toHaveBeenCalled();
  });

  it('loads every update once, keeps the old ones and orders them by issue time', async () => {
    getHeatmap.mockResolvedValue(heatmapDto);
    const wrapper = makeWrapper();
    const { result, rerender } = renderHook(({ trip }) => useHeatmaps(trip), {
      wrapper,
      initialProps: { trip: tripWith([first]) },
    });
    await waitFor(() => expect(result.current).toHaveLength(1));

    rerender({ trip: tripWith([later, first]) });
    await waitFor(() => expect(result.current).toHaveLength(2));
    expect(result.current.map((h) => h.issuedMs)).toEqual([
      Date.parse(first.issued_at),
      Date.parse(later.issued_at),
    ]);
    expect(getHeatmap.mock.calls.map((c) => c[1])).toEqual([first.id, later.id]);
  });

  it('skips updates that have no heatmap', async () => {
    getHeatmap.mockImplementation(async (_trip: string, update: string) =>
      update === later.id ? null : heatmapDto,
    );
    const { result } = renderHook(() => useHeatmaps(tripWith([first, later])), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(getHeatmap).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0]!.issuedMs).toBe(Date.parse(first.issued_at));
  });
});
