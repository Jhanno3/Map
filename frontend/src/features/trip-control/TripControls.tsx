import type { RiskRulesDTO } from '@/api/types';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Panel } from '@/components/Panel';
import type { CommandInput } from '@/hooks/useTripCommands';
import { formatClock, formatMiles } from '@/lib/format';
import type { RouteView, TripView } from '@/mappers/tripMapper';

import { AlternativesPanel } from './AlternativesPanel';
import { SimulatorPanel } from './SimulatorPanel';
import { eventMessage, pauseHint, primaryAction, statusLabel } from './tripStatus';

interface TripControlsProps {
  trip: TripView;
  /** the route shown in the list and map: Start drives this one */
  viewedRoute: RouteView;
  rules: RiskRulesDTO;
  send: (input: CommandInput) => void;
  pending: boolean;
  error: Error | null;
  gpsError: string | null;
  /** on the road: a card floating over the map's top-left corner (stacked above it on phones) */
  floating?: boolean;
  /** the form was edited after planning: Start waits for a new plan */
  outdated?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  planned: 'border-line-3 text-soft',
  driving: 'border-[#3E8E5E] text-[#8FD3A8]',
  paused: 'border-[#C9A13B] text-[#F3C969]',
  blocked: 'border-[#C0504D] text-[#F3B6B6]',
  completed: 'border-accent text-accent',
};

const BUTTON =
  'h-10 cursor-pointer rounded-[9px] px-4 text-[14px] font-semibold disabled:cursor-wait disabled:opacity-60';

/** Start / Pause / Resume / Check again, the trip status, and what just happened (T088). */
export function TripControls({
  trip,
  viewedRoute,
  rules,
  send,
  pending,
  error,
  gpsError,
  floating = false,
  outdated = false,
}: TripControlsProps) {
  const action = primaryAction(trip.status);
  const hint = pauseHint(trip);
  const blockedAdvice = trip.status === 'blocked' ? trip.recommendation.advice : null;
  const offering =
    trip.alternatives.length > 0 && (trip.status === 'driving' || trip.status === 'blocked');

  return (
    <section
      aria-label="Trip controls"
      className={`flex flex-col gap-3 ${
        floating
          ? 'md:absolute md:top-3 md:left-3 md:z-10 md:max-h-[calc(100%-1.5rem)] md:w-[320px] md:overflow-y-auto md:rounded-xl md:shadow-[0_8px_28px_rgba(0,0,0,.55)]'
          : ''
      }`}
    >
      <Panel className="flex flex-col gap-3 px-4 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <span
            role="status"
            className={`rounded-full border px-2.5 py-0.5 text-[12px] font-semibold tracking-wide uppercase ${
              STATUS_COLORS[trip.status] ?? ''
            }`}
          >
            {statusLabel(trip)}
          </span>
          {trip.status !== 'planned' && (
            <span className="font-mono text-xs text-muted">
              mi {formatMiles(trip.progressMiles)} ·{' '}
              {trip.clockMode === 'simulated' ? 'simulated position' : 'GPS'}
            </span>
          )}
        </div>

        {action === 'start' && (
          <button
            type="button"
            className={`${BUTTON} bg-accent text-bg`}
            disabled={pending || outdated}
            onClick={() => send({ command: 'start', routeId: viewedRoute.id })}
          >
            Start trip on Route {viewedRoute.letter}
          </button>
        )}
        {action === 'pause' && (
          <button
            type="button"
            className={`${BUTTON} border border-line-3 bg-raised text-text`}
            disabled={pending}
            onClick={() => send({ command: 'pause' })}
          >
            Pause
          </button>
        )}
        {action === 'resume' && (
          <button
            type="button"
            className={`${BUTTON} bg-accent text-bg`}
            disabled={pending}
            onClick={() => send({ command: 'resume' })}
          >
            Resume
          </button>
        )}
        {action === 'check-again' && (
          <button
            type="button"
            className={`${BUTTON} bg-accent text-bg`}
            disabled={pending}
            onClick={() => send({ command: 'check-again' })}
          >
            Check again
          </button>
        )}

        {hint && <p className="text-[13px] text-soft">{hint}</p>}
        {trip.pauses.length > 0 && (
          <p className="text-xs text-muted">
            {trip.pauses.length} pause{trip.pauses.length > 1 ? 's' : ''} · last from{' '}
            {formatClock(new Date(trip.pauses.at(-1)!.startMs))}
          </p>
        )}
        {trip.events
          .filter((e) => e !== 'blocked' || !blockedAdvice)
          .map((event) => (
            <p key={event} className="rounded-lg bg-raised px-3 py-2 text-[13px] text-text">
              {eventMessage(event)}
            </p>
          ))}
        {gpsError && <p className="text-[13px] text-[#F3C969]">{gpsError}</p>}
      </Panel>

      {blockedAdvice && (
        <div
          role="alert"
          className="rounded-xl border border-[#5A2A2A] bg-[#2A1616] px-4 py-3 text-sm text-[#F3B6B6]"
        >
          <b className="block">Blocked: No Travel ahead.</b>
          {blockedAdvice}
        </div>
      )}
      {error && <ErrorBanner message={error.message} />}
      {offering && <AlternativesPanel trip={trip} rules={rules} send={send} pending={pending} />}
      {trip.clockMode === 'simulated' && trip.status !== 'completed' && (
        <SimulatorPanel trip={trip} collapsible={floating} />
      )}
    </section>
  );
}
