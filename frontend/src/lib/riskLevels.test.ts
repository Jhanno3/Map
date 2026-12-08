import {
  bandsFor,
  heatPalette,
  hexToRgb,
  levelColor,
  levelForValue,
  levelName,
} from '@/lib/riskLevels';
import { rules } from '@/test/fixtures';

describe('levelForValue (bands from GET /risk-rules)', () => {
  it.each([
    [24.99, 1],
    [25, 2],
    [35, 3],
    [54.99, 4],
    [55, 5],
  ])('wind %s mph -> level %s', (v, level) => {
    expect(levelForValue(bandsFor(rules, 'wind'), v)).toBe(level);
  });

  it.each([
    [0.0999, 1],
    [0.1, 2],
    [0.25, 3],
    [1.0, 4],
    [1.0001, 5],
  ])('rain %s in/hr -> level %s', (v, level) => {
    expect(levelForValue(bandsFor(rules, 'rain'), v)).toBe(level);
  });

  it.each([
    [3.0, 4],
    [3.01, 5],
  ])('snow %s in/hr -> level %s', (v, level) => {
    expect(levelForValue(bandsFor(rules, 'snow'), v)).toBe(level);
  });

  it('returns null when no band matches', () => {
    expect(levelForValue([], 1)).toBeNull();
  });
});

describe('colors and names', () => {
  it('converts hex colors', () => {
    expect(hexToRgb('#3FA672')).toEqual([63, 166, 114]);
  });

  it('gives Low a faint tint and every worse level a stronger fill', () => {
    const palette = heatPalette(rules);
    expect(palette[1][3]).toBeGreaterThan(0);
    expect(palette[1][3]).toBeLessThan(40);
    for (const level of [2, 3, 4, 5] as const) {
      expect(palette[level][3]).toBeGreaterThan(palette[(level - 1) as 1 | 2 | 3 | 4][3]);
    }
  });

  it('names levels and handles missing forecasts', () => {
    expect(levelName(rules, 4)).toBe('Severe');
    expect(levelName(rules, null)).toBe('No forecast yet');
    expect(levelColor(rules, 5)).toBe('#A46BE8');
    expect(levelColor(rules, null)).toBe('#3A4654');
  });
});
