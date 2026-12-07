import type { RiskRulesDTO } from '@/api/types';

/** Same shape the backend will generate from its THRESHOLDS table (GET /risk-rules). */
export const RISK_RULES: RiskRulesDTO = {
  levels: [
    { level: 1, name: 'Low', color: '#3FA672' },
    { level: 2, name: 'Moderate', color: '#E3B505' },
    { level: 3, name: 'High', color: '#F07B22' },
    { level: 4, name: 'Severe', color: '#D93A3A' },
    { level: 5, name: 'No Travel', color: '#A46BE8' },
  ],
  thresholds: {
    wind_mph: [
      { level: 1, max_exclusive: 25 },
      { level: 2, min: 25, max_exclusive: 35 },
      { level: 3, min: 35, max_exclusive: 45 },
      { level: 4, min: 45, max_exclusive: 55 },
      { level: 5, min: 55 },
    ],
    rain_in_hr: [
      { level: 1, max_exclusive: 0.1 },
      { level: 2, min: 0.1, max_exclusive: 0.25 },
      { level: 3, min: 0.25, max_exclusive: 0.5 },
      { level: 4, min: 0.5, max_inclusive: 1 },
      { level: 5, min_exclusive: 1 },
    ],
    snow_in_hr: [
      { level: 1, max_exclusive: 0.5 },
      { level: 2, min: 0.5, max_exclusive: 1 },
      { level: 3, min: 1, max_exclusive: 2 },
      { level: 4, min: 2, max_inclusive: 3 },
      { level: 5, min_exclusive: 3 },
    ],
  },
  load_rules: [
    { wind_min: 45, wind_max_exclusive: 55, load_gt_lb: 30000, level: 5 },
    { wind_min: 35, wind_max_exclusive: 45, load_gt_lb: 40000, level: 4 },
  ],
};
