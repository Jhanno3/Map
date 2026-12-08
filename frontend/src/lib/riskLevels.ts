import type { HeatVariable, RiskLevelValue, RiskRulesDTO, ThresholdBandDTO } from '@/api/types';

export const RISK_LEVELS: readonly RiskLevelValue[] = [1, 2, 3, 4, 5];

/** Which band a value falls in. Bands come from GET /risk-rules (the backend's single table). */
export function levelForValue(bands: ThresholdBandDTO[], value: number): RiskLevelValue | null {
  const band = bands.find(
    (b) =>
      (b.min === undefined || value >= b.min) &&
      (b.min_exclusive === undefined || value > b.min_exclusive) &&
      (b.max_exclusive === undefined || value < b.max_exclusive) &&
      (b.max_inclusive === undefined || value <= b.max_inclusive),
  );
  return band ? band.level : null;
}

export function bandsFor(rules: RiskRulesDTO, variable: Exclude<HeatVariable, 'risk'>) {
  const key = { wind: 'wind_mph', rain: 'rain_in_hr', snow: 'snow_in_hr' } as const;
  return rules.thresholds[key[variable]];
}

/**
 * Heatmap fill per level. Low is a faint tint, so an all-clear region still reads as "checked,
 * Low" instead of an empty map; every worse level is clearly stronger.
 */
const HEAT_ALPHA: Record<RiskLevelValue, number> = { 1: 0.1, 2: 0.24, 3: 0.34, 4: 0.44, 5: 0.52 };

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export type Rgba = [number, number, number, number];

/** RGBA (0-255) used by the heatmap for each level. */
export function heatPalette(rules: RiskRulesDTO): Record<RiskLevelValue, Rgba> {
  const entries = rules.levels.map(({ level, color }) => {
    const [r, g, b] = hexToRgb(color);
    return [level, [r, g, b, Math.round(HEAT_ALPHA[level] * 255)] as Rgba] as const;
  });
  return Object.fromEntries(entries) as Record<RiskLevelValue, Rgba>;
}

export function levelColor(rules: RiskRulesDTO, level: RiskLevelValue | null): string {
  if (level === null) return '#3A4654';
  return rules.levels.find((l) => l.level === level)?.color ?? '#3A4654';
}

export function levelName(rules: RiskRulesDTO, level: RiskLevelValue | null): string {
  if (level === null) return 'No forecast yet';
  return rules.levels.find((l) => l.level === level)?.name ?? '—';
}
