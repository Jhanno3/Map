import { knotsFromProfile, metersAtTime } from '@/lib/progress';

describe('metersAtTime', () => {
  const knots = [
    { t: 0, m: 0 },
    { t: 100, m: 1000 },
    { t: 200, m: 1000 }, // pause: time moves, miles do not
    { t: 300, m: 2000 },
  ];

  it('interpolates between knots', () => {
    expect(metersAtTime(knots, 50)).toBe(500);
    expect(metersAtTime(knots, 250)).toBe(1500);
  });

  it('stays still during a pause', () => {
    expect(metersAtTime(knots, 150)).toBe(1000);
  });

  it('clamps before departure and after arrival', () => {
    expect(metersAtTime(knots, -10)).toBe(0);
    expect(metersAtTime(knots, 999)).toBe(2000);
    expect(metersAtTime([], 5)).toBe(0);
  });
});

describe('knotsFromProfile', () => {
  it('shifts the provider profile to the departure time', () => {
    expect(knotsFromProfile(1000, [0, 2], [0, 50])).toEqual([
      { t: 1000, m: 0 },
      { t: 3000, m: 50 },
    ]);
  });
});
