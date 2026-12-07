import { fractionOf, livePoint, tickHours, timelineParts } from '@/lib/timeline';

const H = 3_600_000;
const range = { startMs: 0, endMs: 10 * H };

describe('timeline', () => {
  it('maps times to fractions of the trip, clamped', () => {
    expect(fractionOf(range, 5 * H)).toBe(0.5);
    expect(fractionOf(range, -H)).toBe(0);
    expect(fractionOf(range, 20 * H)).toBe(1);
    expect(fractionOf({ startMs: 5, endMs: 5 }, 5)).toBe(0);
  });

  it('holds the live point at departure before the trip starts (FR-025a)', () => {
    expect(livePoint(range, -2 * H)).toBe(0);
    expect(livePoint(range, 3 * H)).toBe(3 * H);
  });

  it('splits the bar into past, forecast and no-forecast parts', () => {
    expect(timelineParts(range, 2 * H, 6 * H)).toEqual({ live: 0.2, forecast: 0.6 });
    // forecast covers the whole trip
    expect(timelineParts(range, 2 * H, 48 * H)).toEqual({ live: 0.2, forecast: 1 });
    // forecast limit already passed: nothing blue
    expect(timelineParts(range, 5 * H, 3 * H)).toEqual({ live: 0.5, forecast: 0.5 });
  });

  it('chooses readable tick steps', () => {
    expect(tickHours(range)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(tickHours({ startMs: 0, endMs: 40 * H })).toEqual([0, 6, 12, 18, 24, 30, 36]);
  });
});
