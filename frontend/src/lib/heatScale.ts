/**
 * The Wind / Rain / Snow heatmap views (FR-024): the forecast value itself on one sequential blue
 * scale, so normal weather is visible and varies, instead of every Low cell looking the same.
 * The Risk view keeps the 5 level colors. On the dark map the calm end is dark and faint (it
 * recedes) and the strong end is light and opaque.
 *
 * The scale's stops sit on the risk thresholds from /risk-rules, so its marks mean something:
 * the Low band gets the most room (that is where everyday weather lives), then each band an equal
 * share, and the top runs one band width past the No Travel threshold.
 */
import type { HeatVariable, RiskRulesDTO, ThresholdBandDTO } from '@/api/types';
import { bandsFor, hexToRgb, type Rgba } from '@/lib/riskLevels';

export type ValueVariable = Exclude<HeatVariable, 'risk'>;

/** Sequential blue, dark (calm) to light (strong); steps 650 → 100 of the reference ramp. */
export const RAMP_HEX = ['#0f4a96', '#1b64be', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'] as const;
const RAMP = RAMP_HEX.map(hexToRgb);

/** Where 0, each threshold (Moderate, High, Severe, No Travel) and the top sit on the scale. */
export const STOP_POSITIONS = [0, 0.4, 0.55, 0.7, 0.85, 1] as const;

/**
 * Opacity from the calm to the strong end. Wind covers the whole map, so it stays faint; rain and
 * snow only paint where they fall, so even a light shower must stand out on the dark map.
 */
const ALPHA: Record<ValueVariable, readonly [number, number]> = {
  wind: [0.18, 0.68],
  rain: [0.45, 0.9],
  snow: [0.45, 0.9],
};

export const UNITS: Record<ValueVariable, string> = { wind: 'mph', rain: 'in/hr', snow: 'in/hr' };

const PRECIP_FLOOR = 0.2;

const lowerEdge = (b: ThresholdBandDTO) => b.min ?? b.min_exclusive ?? 0;

/** The values at STOP_POSITIONS: 0, the 4 threshold edges, and one band width past the last. */
export function scaleStops(rules: RiskRulesDTO, variable: ValueVariable): number[] {
  const edges = [...bandsFor(rules, variable)]
    .sort((a, b) => a.level - b.level)
    .slice(1)
    .map(lowerEdge);
  const last = edges[edges.length - 1]!;
  const beforeLast = edges[edges.length - 2] ?? 0;
  return [0, ...edges, last + (last - beforeLast)];
}

/** 0..1 along the scale; piecewise linear between the stops, clamped at both ends. */
export function scalePosition(stops: number[], value: number): number {
  if (value <= stops[0]!) return 0;
  for (let i = 1; i < stops.length; i++) {
    if (value <= stops[i]!) {
      const t = (value - stops[i - 1]!) / (stops[i]! - stops[i - 1]!);
      return STOP_POSITIONS[i - 1]! + t * (STOP_POSITIONS[i]! - STOP_POSITIONS[i - 1]!);
    }
  }
  return 1;
}

/** The ramp color at a position, interpolated between its 6 steps. */
export function rampRgb(position: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, position)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const t = x - i;
  const [a, b] = [RAMP[i]!, RAMP[i + 1]!];
  return [0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * t)) as [number, number, number];
}

/** The color a view paints at a scale position; a wet cell starts one step up the ramp. */
export function viewRgb(variable: ValueVariable, position: number): [number, number, number] {
  if (variable === 'wind') return rampRgb(position);
  return rampRgb(PRECIP_FLOOR + (1 - PRECIP_FLOOR) * position);
}

/** CSS gradient of a view's colors, for its legend. */
export function viewGradient(variable: ValueVariable): string {
  const steps = Array.from({ length: 11 }, (_, i) => {
    const [r, g, b] = viewRgb(variable, i / 10);
    return `rgb(${r} ${g} ${b}) ${i * 10}%`;
  });
  return `linear-gradient(to right, ${steps.join(', ')})`;
}

/**
 * Pixel color of every byte of a layer (index = byte), with `null` for "no data" (255).
 * Zero rain or snow is transparent: a dry cell paints nothing. Wind is never hidden.
 */
export function valueLookup(
  rules: RiskRulesDTO,
  variable: ValueVariable,
  scale: number,
  offset: number,
): (Rgba | null)[] {
  const stops = scaleStops(rules, variable);
  return Array.from({ length: 256 }, (_, byte) => {
    if (byte === 255) return null;
    const value = byte * scale + offset;
    if (variable !== 'wind' && value <= 0) return [0, 0, 0, 0] as Rgba;
    const p = scalePosition(stops, value);
    const [low, high] = ALPHA[variable];
    return [...viewRgb(variable, p), Math.round((low + (high - low) * p) * 255)] as Rgba;
  });
}
