import {
  geocode,
  getHeatmap,
  getTrip,
  planTrip,
  sendTripCommand,
  shiftTimes,
} from '@/api/mock/mockApi';
import type { TripCommand, TripCommandBody } from '@/api/types';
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
    expect(trip.clock_mode).toBe('live');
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

describe('mock lifecycle commands', () => {
  async function settle<T>(promise: Promise<T>): Promise<T> {
    await vi.runAllTimersAsync();
    return promise;
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('walks a trip through start, pause, resume, check-again and select-route', async () => {
    const planned = await settle(
      planTrip({
        origin: tripDto.origin,
        destination: tripDto.destination,
        departure_at: tripDto.departure_at,
        load_lb: 42000,
        clock_mode: 'simulated',
      }),
    );
    const send = (command: TripCommand, body: Partial<TripCommandBody> = {}) =>
      settle(
        sendTripCommand(planned.id, command, { observed_at: '2026-12-08T14:00:00Z', ...body }),
      );

    const started = await send('start', { route_id: planned.routes[1]!.id });
    expect(started.status).toBe('driving');
    expect(started.selected_route_id).toBe(planned.routes[1]!.id);

    const paused = await send('pause', { position: { lat: 1, lon: 2 } });
    expect(paused.status).toBe('paused');
    expect(paused.pauses.at(-1)).toMatchObject({
      started_at: '2026-12-08T14:00:00Z',
      ended_at: null,
      lat: 1,
      lon: 2,
      trigger: 'manual',
    });

    const resumed = await send('resume', { observed_at: '2026-12-08T15:00:00Z' });
    expect(resumed.status).toBe('driving');
    expect(resumed.pauses.at(-1)!.ended_at).toBe('2026-12-08T15:00:00Z');

    // nothing is open any more: a second resume changes nothing
    expect((await send('resume')).status).toBe('driving');
    expect((await send('positions')).events).toEqual([]);
    expect((await send('check-again')).status).toBe('driving');

    const switched = await send('select-route', { route_id: planned.routes[2]!.id });
    expect(switched.selected_route_id).toBe(planned.routes[2]!.id);
    expect(switched.alternatives).toEqual([]);
    const kept = await send('select-route');
    expect(kept.selected_route_id).toBe(planned.routes[2]!.id);
  });

  it('starts on the recommended route when none is given', async () => {
    const planned = await settle(
      planTrip({
        origin: tripDto.origin,
        destination: tripDto.destination,
        departure_at: tripDto.departure_at,
        load_lb: 42000,
        clock_mode: 'live',
      }),
    );
    const started = await settle(
      sendTripCommand(planned.id, 'start', { observed_at: '2026-12-08T14:00:00Z' }),
    );
    expect(started.selected_route_id).toBe(planned.recommendation.route_id);
  });
});
