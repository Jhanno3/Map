import type { TripDTO } from '@/api/types';
import { METERS_PER_MILE } from '@/lib/geo';
import { mapTrip } from '@/mappers/tripMapper';
import { tripDto } from '@/test/fixtures';

describe('mapTrip', () => {
  const trip = mapTrip(tripDto);

  it('maps the trip header', () => {
    expect(trip.originLabel).toBe('Dallas');
    expect(trip.destinationLabel).toBe('Denver');
    expect(trip.departureMs).toBe(Date.parse(tripDto.departure_at));
    expect(trip.intervalMiles).toBe(25);
    expect(trip.latestWeatherUpdateId).toBe(tripDto.weather_updates[0]!.id);
  });

  it('gives routes letters, colors and names', () => {
    expect(trip.routes.map((r) => r.letter)).toEqual(['A', 'B', 'C']);
    expect(trip.routes[0]!.name).toBe('US-287 direct');
    expect(new Set(trip.routes.map((r) => r.color)).size).toBe(3);
  });

  it('decodes geometry as [lon, lat] and scales distances to the route total', () => {
    const r = trip.routes[0]!;
    expect(r.path[0]![0]).toBeCloseTo(-96.797, 3);
    expect(r.path[0]![1]).toBeCloseTo(32.7767, 3);
    expect(r.cumMeters.at(-1)! / METERS_PER_MILE).toBeCloseTo(r.totalMiles, 1);
  });

  it('marks the recommended route and the blocked one', () => {
    const rec = trip.routes.find((r) => r.isRecommended)!;
    expect(rec.id).toBe(tripDto.recommendation.route_id);
    expect(trip.recommendation.letter).toBe(rec.letter);
    expect(trip.routes.some((r) => !r.eligible && r.rank === null)).toBe(true);
  });

  it('slices one path per risk segment', () => {
    const r = trip.routes[1]!;
    expect(r.segments).toHaveLength(r.checkpoints.length - 1);
    expect(r.segments.every((s) => s.path.length >= 2)).toBe(true);
  });

  it('uses the trip schedule for the scheduled route and the profile for the others', () => {
    const rec = trip.routes.find((r) => r.isRecommended)!;
    const other = trip.routes.find((r) => !r.isRecommended)!;
    expect(rec.knots[0]!.t).toBe(trip.departureMs);
    expect(rec.knots).toHaveLength(tripDto.schedule.knots.length);
    expect(other.knots.at(-1)!.t).toBeCloseTo(trip.departureMs + other.travelSeconds * 1000, -4);
  });

  it('handles a trip with no recommendation and no weather updates', () => {
    const blocked = mapTrip({
      ...tripDto,
      recommendation: { ...tripDto.recommendation, route_id: null, blocked: true },
      weather_updates: [],
      routes: tripDto.routes.map((r) => ({ ...r, label: 'Plain label' })),
    });
    expect(blocked.recommendation.letter).toBeNull();
    expect(blocked.latestWeatherUpdateId).toBeNull();
    expect(blocked.routes[0]!.name).toBe('Plain label');
  });

  it("keeps the server's notice about fewer routes", () => {
    expect(trip.routeNotice).toBeNull();
    const notice = 'Only 2 distinct routes were found between these places.';
    expect(mapTrip({ ...tripDto, route_notice: notice }).routeNotice).toBe(notice);
  });
});

describe('mapTrip on the road (US4)', () => {
  const [a, b] = tripDto.routes;
  const started: TripDTO = {
    ...tripDto,
    status: 'paused',
    clock_mode: 'simulated',
    selected_route_id: a!.id,
    schedule: {
      knots: [
        ['2026-12-08T14:00:00Z', 0],
        ['2026-12-08T20:00:00Z', 500_000],
      ],
    },
    pauses: [
      { started_at: '2026-12-08T15:00:00Z', ended_at: null, lat: 35, lon: -100, trigger: 'auto' },
    ],
    alternatives: [{ ...b!, id: 'alt-1', label: 'Alternative 1 · via US-287', generation: 1 }],
    changed_checkpoints: [`${a!.id}:2`],
    events: ['auto_paused'],
  };
  const view = mapTrip(started);

  it('keeps the clock mode, the driven route, the events and the latest update time', () => {
    expect(view.clockMode).toBe('simulated');
    expect(view.selectedRouteId).toBe(a!.id);
    expect(view.events).toEqual(['auto_paused']);
    expect(view.latestIssuedMs).toBe(
      Math.max(...tripDto.weather_updates.map((u) => Date.parse(u.issued_at))),
    );
  });

  it('starts the timeline at the real start and ends it at the scheduled arrival', () => {
    expect(view.startMs).toBe(Date.parse('2026-12-08T14:00:00Z'));
    const driven = view.routes.find((r) => r.id === a!.id)!;
    expect(driven.arrivalMs).toBe(Date.parse('2026-12-08T20:00:00Z'));
  });

  it('maps pauses with their trigger and position (FR-036)', () => {
    expect(view.pauses).toEqual([
      {
        startMs: Date.parse('2026-12-08T15:00:00Z'),
        endMs: null,
        trigger: 'auto',
        position: [-100, 35],
      },
    ]);
  });

  it('numbers the offered alternatives and flags changed checkpoints (FR-032, FR-025j)', () => {
    expect(view.alternatives.map((r) => [r.letter, r.name, r.generation])).toEqual([
      ['1', 'via US-287', 1],
    ]);
    const driven = view.routes.find((r) => r.id === a!.id)!;
    expect(driven.checkpoints.filter((c) => c.changed).map((c) => c.index)).toEqual([2]);
  });
});
