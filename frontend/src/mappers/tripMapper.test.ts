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
