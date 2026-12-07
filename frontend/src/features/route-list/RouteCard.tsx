import type { RiskRulesDTO } from '@/api/types';
import { Stat } from '@/components/Stat';
import { formatClock, formatDuration, formatMiles } from '@/lib/format';
import { levelColor } from '@/lib/riskLevels';
import type { RouteView } from '@/mappers/tripMapper';

interface RouteCardProps {
  route: RouteView;
  rules: RiskRulesDTO;
  active: boolean;
  onSelect: () => void;
}

function RankBadge({ route }: { route: RouteView }) {
  if (route.isRecommended) {
    return (
      <span className="rounded-full bg-accent px-2 py-1 text-[11px] font-semibold tracking-wide text-bg">
        RECOMMENDED
      </span>
    );
  }
  if (!route.eligible) {
    return (
      <span className="rounded-full border border-[#A46BE8] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#C9A3F5]">
        NO TRAVEL
      </span>
    );
  }
  return <span className="font-mono text-muted">#{route.rank}</span>;
}

export function RouteCard({ route, rules, active, onSelect }: RouteCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`flex cursor-pointer flex-col gap-2.5 rounded-xl border px-4 py-3.5 text-left transition-colors ${
        active ? 'border-accent bg-raised' : 'border-line bg-panel hover:border-line-3'
      }`}
    >
      <span className="flex w-full items-center gap-2.5">
        <span
          className="inline-flex size-[26px] items-center justify-center rounded-[7px] text-[13px] font-semibold text-bg"
          style={{ background: route.color }}
        >
          {route.letter}
        </span>
        <span className="flex flex-1 flex-col">
          <strong className="text-[15px] font-semibold">{route.name}</strong>
          <span className="text-xs text-muted">
            {formatMiles(route.totalMiles)} mi · {formatDuration(route.travelSeconds)} · arrives{' '}
            {formatClock(new Date(route.arrivalMs))}
          </span>
        </span>
        <RankBadge route={route} />
      </span>

      <span className="flex h-2 w-full gap-px overflow-hidden rounded bg-bg" aria-hidden="true">
        {route.segments.map((s) => (
          <span
            key={s.fromMile}
            style={{ flex: `${s.toMile - s.fromMile} 1 0`, background: levelColor(rules, s.level) }}
          />
        ))}
      </span>

      <span className="grid w-full grid-cols-4 gap-2">
        <Stat
          label="Severe mi"
          value={formatMiles(route.severeMiles)}
          color={route.severeMiles > 0 ? '#F08A8A' : undefined}
        />
        <Stat label="High mi" value={formatMiles(route.highMiles)} />
        <Stat
          label="Avg risk"
          value={route.averageRisk === null ? '—' : route.averageRisk.toFixed(2)}
        />
        <Stat
          label="No travel"
          value={formatMiles(route.noTravelMiles)}
          color={route.noTravelMiles > 0 ? '#C9A3F5' : undefined}
        />
      </span>

      {route.unknownMiles > 0 && (
        <span className="text-xs text-[#E3B505]">
          {formatMiles(route.unknownMiles)} mi have no forecast yet and are not counted.
        </span>
      )}
    </button>
  );
}
