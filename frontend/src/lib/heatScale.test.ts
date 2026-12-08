import { hexToRgb } from '@/lib/riskLevels';
import {
  RAMP_HEX,
  rampRgb,
  scalePosition,
  scaleStops,
  STOP_POSITIONS,
  valueLookup,
} from '@/lib/heatScale';
import { rules } from '@/test/fixtures';

describe('heat scale for the Wind / Rain / Snow views (FR-024)', () => {
  it('puts its marks on the risk thresholds from the rules', () => {
    expect(scaleStops(rules, 'wind')).toEqual([0, 25, 35, 45, 55, 65]);
    expect(scaleStops(rules, 'rain')).toEqual([0, 0.1, 0.25, 0.5, 1, 1.5]);
    expect(scaleStops(rules, 'snow')).toEqual([0, 0.5, 1, 2, 3, 4]);
  });

  it('gives everyday weather (the Low band) the most room, and clamps at both ends', () => {
    const stops = scaleStops(rules, 'wind');
    expect(scalePosition(stops, 25)).toBe(STOP_POSITIONS[1]);
    expect(scalePosition(stops, 55)).toBe(STOP_POSITIONS[4]);
    expect(scalePosition(stops, 12.5)).toBeCloseTo(0.2);
    expect(scalePosition(stops, -3)).toBe(0);
    expect(scalePosition(stops, 200)).toBe(1);
  });

  it('runs along one blue ramp from dark to light', () => {
    expect(rampRgb(0)).toEqual(hexToRgb(RAMP_HEX[0]));
    expect(rampRgb(1)).toEqual(hexToRgb(RAMP_HEX[5]));
    const lightness = (rgb: number[]) => rgb[0]! + rgb[1]! + rgb[2]!;
    expect(lightness(rampRgb(0.5))).toBeGreaterThan(lightness(rampRgb(0.2)));
  });

  it('makes normal winds visible and different from each other', () => {
    const wind = valueLookup(rules, 'wind', 0.5, 0);
    const calm = wind[2 * 2]!; // 2 mph
    const breezy = wind[18 * 2]!; // 18 mph, still Low
    expect(calm[3]).toBeGreaterThan(0);
    expect(breezy[3]).toBeGreaterThan(calm[3]);
    expect(breezy.slice(0, 3)).not.toEqual(calm.slice(0, 3));
  });

  it('leaves dry cells transparent and no-data bytes undrawn', () => {
    const rain = valueLookup(rules, 'rain', 0.01, 0);
    expect(rain[0]![3]).toBe(0);
    expect(rain[5]![3]).toBeGreaterThan(0); // 0.05 in/hr
    expect(rain[255]).toBeNull();
    expect(valueLookup(rules, 'snow', 0.02, 0)[0]![3]).toBe(0);
  });
});

describe('precipitation visibility', () => {
  it('paints light rain and snow brighter and more opaque than calm wind', () => {
    const wind = valueLookup(rules, 'wind', 0.5, 0)[2]!; // 1 mph
    const rain = valueLookup(rules, 'rain', 0.01, 0)[2]!; // 0.02 in/hr
    const snow = valueLookup(rules, 'snow', 0.02, 0)[2]!; // 0.04 in/hr
    expect(rain[3]).toBeGreaterThan(wind[3] * 2);
    expect(snow[3]).toBeGreaterThan(wind[3] * 2);
    expect(rain[2]).toBeGreaterThan(wind[2]); // lighter blue than the ramp's darkest step
  });
});
