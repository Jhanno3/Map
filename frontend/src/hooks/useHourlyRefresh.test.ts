import { renderHook } from '@testing-library/react';

import {
  REFRESH_EVERY_MS,
  RETRY_AFTER_MS,
  refreshDue,
  useHourlyRefresh,
} from '@/hooks/useHourlyRefresh';
import type { CommandInput } from '@/hooks/useTripCommands';
import { trip } from '@/test/fixtures';

describe('refreshDue (T087, FR-025j)', () => {
  const issued = 1_000_000_000;
  const driving = { ...trip, status: 'driving' as const, latestIssuedMs: issued };

  it('is due once the latest update is an hour old', () => {
    expect(refreshDue(driving, issued + REFRESH_EVERY_MS - 1)).toBe(false);
    expect(refreshDue(driving, issued + REFRESH_EVERY_MS)).toBe(true);
  });

  it('only for a driving trip with an update', () => {
    const late = issued + 2 * REFRESH_EVERY_MS;
    expect(refreshDue({ ...driving, status: 'paused' }, late)).toBe(false);
    expect(refreshDue({ ...driving, latestIssuedMs: null }, late)).toBe(false);
  });
});

describe('useHourlyRefresh (T087)', () => {
  const issued = Date.UTC(2026, 11, 8, 13);
  const driving = { ...trip, status: 'driving' as const, latestIssuedMs: issued };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(issued + 30 * 60_000);
  });
  afterEach(() => vi.useRealTimers());

  it('asks for an update once the last one is an hour old, checking every few seconds', () => {
    const send = vi.fn<(input: CommandInput) => void>();
    renderHook(() => useHourlyRefresh(driving, send, false, 1000));
    expect(send).not.toHaveBeenCalled();

    vi.advanceTimersByTime(30 * 60_000);
    expect(send).toHaveBeenCalledWith({ command: 'refresh' });
  });

  it('asks right away when the page opens on an old update', () => {
    vi.setSystemTime(issued + 2 * REFRESH_EVERY_MS);
    const send = vi.fn<(input: CommandInput) => void>();
    renderHook(() => useHourlyRefresh(driving, send, false));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('waits while a command is in flight, and only for a driving trip', () => {
    vi.setSystemTime(issued + 2 * REFRESH_EVERY_MS);
    const send = vi.fn<(input: CommandInput) => void>();
    renderHook(() => useHourlyRefresh(driving, send, true));
    renderHook(() => useHourlyRefresh({ ...driving, status: 'paused' }, send, false));
    renderHook(() => useHourlyRefresh(null, send, false));
    vi.advanceTimersByTime(60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it('retries a failed update after a minute, not in a burst', () => {
    vi.setSystemTime(issued + 2 * REFRESH_EVERY_MS);
    const send = vi.fn<(input: CommandInput) => void>();
    const { rerender } = renderHook(
      ({ pending }) => useHourlyRefresh(driving, send, pending, 1000),
      { initialProps: { pending: false } },
    );
    expect(send).toHaveBeenCalledTimes(1);
    // The call fails: in flight, then settled with the trip unchanged.
    rerender({ pending: true });
    rerender({ pending: false });
    vi.advanceTimersByTime(RETRY_AFTER_MS - 1000);
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
