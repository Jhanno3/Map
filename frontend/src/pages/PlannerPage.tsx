import { useCallback, useMemo } from 'react';

import { ErrorBanner } from '@/components/ErrorBanner';
import { Panel } from '@/components/Panel';
import { Spinner } from '@/components/Spinner';
import { CheckpointTable } from '@/features/checkpoints/CheckpointTable';
import { MapToolbar } from '@/features/map/MapToolbar';
import { MapView } from '@/features/map/MapView';
import { RouteList } from '@/features/route-list/RouteList';
import { Timeline } from '@/features/timeline/Timeline';
import { TripForm } from '@/features/trip-form/TripForm';
import { useLiveClock } from '@/hooks/useLiveClock';
import { usePlayback } from '@/hooks/usePlayback';
import { useSavedTripId } from '@/hooks/useSavedTripId';
import { usePlanTrip, useRiskRules, useTrip } from '@/hooks/useTripQueries';
import type { TimelineRange } from '@/lib/timeline';
import { useMapUiStore } from '@/state/mapUiStore';

export function PlannerPage() {
  const [tripId, setTripId] = useSavedTripId();
  const forgetTrip = useCallback(() => setTripId(null), [setTripId]);
  const plan = usePlanTrip(setTripId);
  const trip = useTrip(tripId, forgetTrip);
  const { data: rules, error: rulesError } = useRiskRules();
  const viewedRouteId = useMapUiStore((s) => s.viewedRouteId);

  const activeRoute = useMemo(() => {
    if (!trip) return null;
    const id = viewedRouteId ?? trip.recommendation.routeId ?? trip.routes[0]?.id;
    return trip.routes.find((r) => r.id === id) ?? null;
  }, [trip, viewedRouteId]);

  const range = useMemo<TimelineRange | null>(
    () =>
      trip && activeRoute ? { startMs: trip.departureMs, endMs: activeRoute.arrivalMs } : null,
    [trip, activeRoute],
  );

  useLiveClock();
  usePlayback(range);

  return (
    <div className="box-border flex min-h-screen flex-col gap-5 px-6 pt-5 pb-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-[220px] flex-col gap-1">
          <span className="font-mono text-[11px] tracking-[.12em] text-muted uppercase">
            Weather-aware truck routing
          </span>
          <h1 className="text-[22px] font-semibold">Route planner</h1>
        </div>
        <TripForm onSubmit={(req) => plan.mutate(req)} submitting={plan.isPending} />
      </header>

      {plan.error && <ErrorBanner message={plan.error.message} />}
      {rulesError && <ErrorBanner message="Could not load the risk rules." />}

      {rules && (
        <main className="flex flex-wrap items-start gap-5">
          <section
            aria-label="Route options"
            className="flex max-w-[420px] flex-[1_1_340px] flex-col gap-3"
          >
            {plan.isPending && (
              <Panel className="px-4 py-6">
                <Spinner label="Planning routes and checking the weather…" />
              </Panel>
            )}
            {!plan.isPending && trip && activeRoute && (
              <RouteList trip={trip} rules={rules} activeRouteId={activeRoute.id} />
            )}
            {!plan.isPending && !trip && (
              <Panel className="flex flex-col gap-2 px-4 py-5">
                <h2 className="text-[15px] font-semibold">No trip yet</h2>
                <p className="text-soft">
                  Enter origin, destination, departure and load, then press <b>Plan route</b>. You
                  get 3 routes ranked by weather risk at the time the truck reaches each point.
                </p>
              </Panel>
            )}
          </section>

          <section aria-label="Map" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
            <MapToolbar rules={rules} intervalMiles={trip?.intervalMiles ?? null} />
            <MapView trip={trip} activeRoute={activeRoute} rules={rules} range={range} />
            {trip && range && (
              <Timeline
                range={range}
                forecastLimitMs={trip.forecastLimitMs}
                forecastLimitMile={trip.forecastLimitMile}
              />
            )}
            {activeRoute && <CheckpointTable route={activeRoute} rules={rules} />}
          </section>
        </main>
      )}
    </div>
  );
}
