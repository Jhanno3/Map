import type { RiskRulesDTO } from '@/api/types';
import { Panel } from '@/components/Panel';
import { RiskTag } from '@/components/RiskTag';
import { formatClock, formatDuration, formatMiles } from '@/lib/format';
import { levelColor, levelName } from '@/lib/riskLevels';
import type { RouteView } from '@/mappers/tripMapper';
import { useMapUiStore } from '@/state/mapUiStore';

/** Header, and whether the column holds numbers (right-aligned so the digits line up). */
const COLUMNS: [string, boolean][] = [
  ['Mile', true],
  ['ETA', false],
  ['Wind mph', true],
  ['Gust mph', true],
  ['Rain in/hr', true],
  ['Snow in/hr', true],
  ['Risk', false],
  ['Reason', false],
];

export function CheckpointTable({ route, rules }: { route: RouteView; rules: RiskRulesDTO }) {
  const selected = useMapUiStore((s) => s.selectedCheckpoint);
  const select = useMapUiStore((s) => s.selectCheckpoint);

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3.5 py-3">
        <h3 className="text-[13px] font-semibold">
          Checkpoints · Route {route.letter} ({route.checkpoints.length})
        </h3>
        <span className="text-xs text-muted">
          {formatMiles(route.totalMiles)} mi · {formatDuration(route.travelSeconds)} · Severe{' '}
          {formatMiles(route.severeMiles)} mi · High {formatMiles(route.highMiles)} mi
        </span>
      </div>
      {/* Focusable so keyboard users can scroll the list (WCAG 2.1.1); drag its corner to resize. */}
      <div
        role="region"
        aria-label={`Checkpoint list, Route ${route.letter}`}
        tabIndex={0}
        className={`min-h-[120px] resize-y overflow-auto ${
          route.checkpoints.length > 9 ? 'h-[360px]' : ''
        }`}
      >
        <table className="w-full border-collapse font-mono text-[13px]">
          <thead className="sticky top-0 bg-panel">
            <tr className="text-left text-xs text-muted">
              {COLUMNS.map(([h, numeric]) => (
                <th
                  key={h}
                  scope="col"
                  className={`px-2 py-2 font-medium first:pl-3.5 ${numeric ? 'text-right' : ''}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {route.checkpoints.map((c) => (
              <tr
                key={c.index}
                onClick={() => select(c.index)}
                aria-selected={selected === c.index}
                className={`cursor-pointer border-t border-grid hover:bg-raised ${
                  selected === c.index ? 'bg-active' : ''
                }`}
              >
                <td className="px-2 py-[7px] pl-3.5 text-right">{formatMiles(c.mile)}</td>
                <td className="px-2 whitespace-nowrap">{formatClock(new Date(c.etaMs))}</td>
                {c.weather ? (
                  <>
                    <td className="px-2 text-right">{Math.round(c.weather.wind_mph)}</td>
                    <td className="px-2 text-right text-muted">{Math.round(c.weather.gust_mph)}</td>
                    <td className="px-2 text-right">{c.weather.rain_in_hr.toFixed(2)}</td>
                    <td className="px-2 text-right">{c.weather.snow_in_hr.toFixed(1)}</td>
                  </>
                ) : (
                  <td className="px-2 font-sans text-muted" colSpan={4}>
                    no forecast yet
                  </td>
                )}
                <td className="px-2">
                  <span className="inline-flex items-center gap-1.5">
                    <RiskTag name={levelName(rules, c.level)} color={levelColor(rules, c.level)} />
                    {c.changed && (
                      <span
                        className="rounded border border-text/60 px-1 font-sans text-xs font-semibold tracking-wide text-text"
                        title="Its risk level changed in the latest weather update"
                      >
                        CHANGED
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-2 font-sans text-muted">{c.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
