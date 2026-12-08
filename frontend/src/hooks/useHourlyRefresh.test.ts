import { REFRESH_EVERY_MS, refreshDue } from '@/hooks/useHourlyRefresh';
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
