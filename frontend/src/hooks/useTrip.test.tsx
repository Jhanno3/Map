import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import { ApiError } from '@/api/client';
import { useTrip } from '@/hooks/useTripQueries';
import { tripDto } from '@/test/fixtures';

const getTrip = vi.fn();
vi.mock('@/api/trips', () => ({
  getTrip: (id: string) => getTrip(id),
  getHeatmap: vi.fn(),
  planTrip: vi.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => getTrip.mockReset());

describe('useTrip', () => {
  it('loads a saved trip from the server', async () => {
    getTrip.mockResolvedValue(tripDto);
    const { result } = renderHook(() => useTrip(tripDto.id), { wrapper });
    await waitFor(() => expect(result.current?.id).toBe(tripDto.id));
  });

  it('forgets a trip the server no longer has, without retrying', async () => {
    getTrip.mockRejectedValue(new ApiError(404, 'not_found', 'No trip has the id old.'));
    const onNotFound = vi.fn();
    renderHook(() => useTrip('old', onNotFound), { wrapper });
    await waitFor(() => expect(onNotFound).toHaveBeenCalledTimes(1));
    expect(getTrip).toHaveBeenCalledTimes(1);
  });

  it('retries other failures twice', async () => {
    getTrip.mockRejectedValue(new ApiError(502, 'provider_unavailable', 'down'));
    const onNotFound = vi.fn();
    renderHook(() => useTrip('t1', onNotFound), { wrapper });
    await waitFor(() => expect(getTrip).toHaveBeenCalledTimes(3)); // first try + 2 retries
    expect(onNotFound).not.toHaveBeenCalled();
  });
});
