import { geocode, getHeatmap, getTrip, planTrip, shiftTimes } from '@/api/mock/mockApi';
import { tripDto } from '@/test/fixtures';

describe('mock API', () => {
  it('shifts every ISO timestamp and leaves other values alone', () => {
    const shifted = shiftTimes({ a: '2026-12-08T12:00:00Z', b: ['x', 3], c: null }, 3_600_000);
    expect(shifted).toEqual({ a: '2026-12-08T13:00:00.000Z', b: ['x', 3], c: null });
  });

  it('moves the sample trip and heatmap to the requested departure', async () => {
    vi.useFakeTimers();
    const departure = '2027-01-02T08:00:00.000Z';
    const tripPromise = planTrip({
      origin: tripDto.origin,
      destination: tripDto.destination,
      departure_at: departure,
      load_lb: 42000,
      clock_mode: 'live',
    });
    await vi.runAllTimersAsync();
    const trip = await tripPromise;
    expect(trip.departure_at).toBe(departure);
    const heatPromise = getHeatmap(trip.id, trip.weather_updates[0]!.id);
    await vi.runAllTimersAsync();
    expect((await heatPromise).frames_start).toBe(departure);
    const again = getTrip(trip.id);
    await vi.runAllTimersAsync();
    expect((await again).id).toBe(trip.id);
    const missing = getTrip('other').catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await missing).toMatchObject({ status: 404, code: 'not_found' });
    vi.useRealTimers();
  });

  it('suggests places containing the query', async () => {
    expect((await geocode('den')).map((p) => p.label)).toEqual(['Denver, Colorado, United States']);
  });
});
