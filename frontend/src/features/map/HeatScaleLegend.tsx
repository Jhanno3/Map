import type { RiskRulesDTO } from '@/api/types';
import {
  scaleStops,
  STOP_POSITIONS,
  UNITS,
  viewGradient,
  type ValueVariable,
} from '@/lib/heatScale';

const TITLES: Record<ValueVariable, string> = { wind: 'Wind', rain: 'Rain', snow: 'Snow' };
const THRESHOLD_NAMES = ['Moderate', 'High', 'Severe', 'No Travel'];

const format = (variable: ValueVariable, value: number) =>
  variable === 'wind' ? String(Math.round(value)) : value.toFixed(2).replace(/0$/, '');

/** Legend of the Wind / Rain / Snow view: the value scale, marked at the risk thresholds. */
export function HeatScaleLegend({
  rules,
  variable,
}: {
  rules: RiskRulesDTO;
  variable: ValueVariable;
}) {
  const stops = scaleStops(rules, variable);
  const gradient = viewGradient(variable);
  const marks = stops.slice(1, -1).map((value, i) => ({
    value,
    position: STOP_POSITIONS[i + 1]!,
    name: THRESHOLD_NAMES[i]!,
  }));
  const label = `${TITLES[variable]} in ${UNITS[variable]}, from 0 to ${format(variable, stops.at(-1)!)} or more. ${marks
    .map((m) => `${m.name} from ${format(variable, m.value)}`)
    .join(', ')}.`;

  return (
    <div
      role="img"
      aria-label={label}
      className="pointer-events-none absolute top-3 right-3 w-56 rounded-lg bg-bg/85 px-2.5 pt-2 pb-1.5 text-[11px] text-soft"
    >
      <div className="mb-1.5 flex justify-between">
        <span>
          {TITLES[variable]} <span className="text-muted">({UNITS[variable]})</span>
        </span>
        <span className="text-muted">marks = risk thresholds</span>
      </div>
      <div className="relative h-2 rounded-sm" style={{ background: gradient }}>
        {marks.map((m) => (
          <i
            key={m.name}
            className="absolute -top-0.5 h-3 w-px bg-text/70"
            style={{ left: `${m.position * 100}%` }}
          />
        ))}
      </div>
      <div className="relative mt-1 h-3.5 font-mono text-tick" aria-hidden="true">
        <span className="absolute left-0">0</span>
        {marks.map((m) => (
          <span
            key={m.name}
            className="absolute -translate-x-1/2"
            style={{ left: `${m.position * 100}%` }}
          >
            {format(variable, m.value)}
          </span>
        ))}
      </div>
    </div>
  );
}
