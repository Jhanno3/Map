import {
  formatClock,
  formatDuration,
  formatMiles,
  formatOffset,
  formatPounds,
  hoursBetween,
  toDateTimeLocal,
} from '@/lib/format';

describe('format', () => {
  it('formats durations as hours and minutes', () => {
    expect(formatDuration(46_080)).toBe('12h 48m');
    expect(formatDuration(59)).toBe('0h 01m');
  });

  it('formats offsets from the departure', () => {
    expect(formatOffset(0, 3 * 3_600_000)).toBe('+3h');
    expect(formatOffset(0, 200 * 60_000)).toBe('+3h 20m');
    expect(formatOffset(3_600_000, 0)).toBe('−1h');
  });

  it('formats miles, pounds and hours', () => {
    expect(formatMiles(1240.6)).toBe('1,241');
    expect(formatPounds(42000)).toBe('42,000 lb');
    expect(hoursBetween(0, 7_200_000)).toBe(2);
  });

  it('shows the day of the month with the time', () => {
    expect(formatClock(new Date(2026, 11, 9, 13, 52))).toBe('Wed Dec 9, 13:52');
    expect(formatClock(new Date(2026, 11, 10, 0, 5))).toBe('Thu Dec 10, 00:05');
  });

  it('builds a datetime-local value in local time', () => {
    expect(toDateTimeLocal(new Date(2026, 11, 8, 6, 5))).toBe('2026-12-08T06:05');
  });
});
