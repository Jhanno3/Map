import type { RiskRulesDTO } from '@/api/types';
import { Panel } from '@/components/Panel';
import { Stat } from '@/components/Stat';
import { drivenRoute } from '@/hooks/useTripCommands';
import type { CommandInput } from '@/hooks/useTripCommands';
import { formatDuration, formatMiles } from '@/lib/format';
import { levelColor } from '@/lib/riskLevels';
import type { TripView } from '@/mappers/tripMapper';
import { useMapUiStore } from '@/state/mapUiStore';

interface AlternativesPanelProps {
  trip: TripView;
  rules: RiskRulesDTO;
  send: (input: CommandInput) => void;
  pending: boolean;
}

/**
 * After a resume finds High, Severe or No Travel ahead: 3 routes from the truck, best first, and
 * the choice to switch or keep the current one (FR-032). Each keeps the road already driven, so
 * miles and risk compare whole trips.
 */
export function AlternativesPanel({ trip, rules, send, pending }: AlternativesPanelProps) {
  const current = drivenRoute(trip);
  const viewRoute = useMapUiStore((s) => s.viewRoute);
  return (
    <Panel className="flex flex-col gap-3 border-accent px-4 py-3.5">
      <div role="heading" aria-level={2} className="text-[15px] font-semibold">
        Routes from here
      </div>
      <p className="text-[13px] text-soft">
        The road ahead has High risk or worse. Compare, then switch or keep Route {current?.letter}.
      </p>
      <ul className="flex flex-col gap-2">
        {trip.alternatives.map((route) => (
          <li
            key={route.id}
            className="flex flex-col gap-2 rounded-lg border border-line bg-raised px-3 py-2.5"
          >
            <button
              type="button"
              className="flex cursor-pointer items-center justify-between text-left"
              onClick={() => viewRoute(route.id)}
            >
              <span className="flex flex-col">
                <strong className="text-[14px]">
                  {route.letter}. {route.name}
                </strong>
                <span className="text-xs text-muted">
                  {formatMiles(route.totalMiles)} mi · {formatDuration(route.travelSeconds)}
                </span>
              </span>
              <span className="font-mono text-xs text-muted">
                {route.eligible ? `#${route.rank}` : 'NO TRAVEL'}
              </span>
            </button>
            <span className="flex gap-4 text-[13px]">
              <Stat
                label="Severe mi"
                value={formatMiles(route.severeMiles)}
                color={route.severeMiles > 0 ? levelColor(rules, 4) : undefined}
              />
              <Stat
                label="High mi"
                value={formatMiles(route.highMiles)}
                color={route.highMiles > 0 ? levelColor(rules, 3) : undefined}
              />
              <Stat
                label="No travel"
                value={formatMiles(route.noTravelMiles)}
                color={route.noTravelMiles > 0 ? levelColor(rules, 5) : undefined}
              />
            </span>
            <button
              type="button"
              disabled={pending || !route.eligible}
              className="h-9 cursor-pointer rounded-lg bg-accent text-[13px] font-semibold text-bg disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => send({ command: 'select-route', routeId: route.id })}
            >
              Switch to {route.letter}
            </button>
          </li>
        ))}
      </ul>
      {current && trip.status === 'driving' && (
        <button
          type="button"
          disabled={pending}
          className="h-9 cursor-pointer rounded-lg border border-line-3 text-[13px] text-text"
          onClick={() => send({ command: 'select-route', routeId: current.id })}
        >
          Keep Route {current.letter}
        </button>
      )}
    </Panel>
  );
}
