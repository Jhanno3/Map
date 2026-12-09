import { byRank, fasterButRiskier } from '@/features/route-list/tradeoffs';
import type { RouteView } from '@/mappers/tripMapper';
import { trip } from '@/test/fixtures';

const base = trip.routes[0]!;
const route = (letter: string, extra: Partial<RouteView>): RouteView => ({
  ...base,
  id: letter,
  letter,
  eligible: true,
  severeMiles: 0,
  highMiles: 0,
  averageRisk: 1,
  travelSeconds: 13 * 3600,
  ...extra,
});

describe('byRank (route cards)', () => {
  it('puts #1 first and routes that cannot be driven last', () => {
    const routes = [
      route('A', { rank: 3 }),
      route('B', { rank: null, eligible: false }),
      route('C', { rank: 1 }),
      route('D', { rank: 2 }),
    ];
    expect(byRank(routes).map((r) => r.letter)).toEqual(['C', 'D', 'A', 'B']);
  });
});

describe('fasterButRiskier (why a faster route lost)', () => {
  const best = route('B', { rank: 1, averageRisk: 1, travelSeconds: 13 * 3600 + 38 * 60 });

  it('names the criterion a faster route lost on', () => {
    const routes = [
      route('A', { rank: 3, averageRisk: 1.06, travelSeconds: 13 * 3600 + 32 * 60 }),
      best,
      route('C', { rank: 2, travelSeconds: 14 * 3600 }),
    ];
    expect(fasterButRiskier(routes, 'B')).toEqual([
      'Route A is faster (13h 32m vs 13h 38m) but has a higher average risk (1.06 vs 1.00).',
    ]);
  });

  it('checks Severe miles, then High miles, then No Travel', () => {
    const fast = { travelSeconds: 12 * 3600 };
    const lines = fasterButRiskier(
      [
        best,
        route('S', { ...fast, severeMiles: 12 }),
        route('H', { ...fast, highMiles: 30 }),
        route('N', { ...fast, eligible: false, rank: null }),
      ],
      'B',
    );
    expect(lines).toHaveLength(3);
    expect(lines).toEqual(
      expect.arrayContaining([
        'Route S is faster (12h 00m vs 13h 38m) but has more Severe miles (12 vs 0).',
        'Route H is faster (12h 00m vs 13h 38m) but has more High miles (30 vs 0).',
        'Route N is faster (12h 00m vs 13h 38m) but crosses No Travel conditions.',
      ]),
    );
  });

  it('says nothing without a recommendation or a faster route', () => {
    expect(fasterButRiskier([best], 'B')).toEqual([]);
    expect(fasterButRiskier([best, route('A', { travelSeconds: 1 })], null)).toEqual([]);
  });
});
