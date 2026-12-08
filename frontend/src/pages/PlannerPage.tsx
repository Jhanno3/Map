import { useCallback, useMemo, useState } from 'react';

import { ErrorBanner } from '@/components/ErrorBanner';
import { Panel } from '@/components/Panel';
import { Spinner } from '@/components/Spinner';
import { CheckpointTable } from '@/features/checkpoints/CheckpointTable';
import { MapToolbar } from '@/features/map/MapToolbar';
import { MapView } from '@/features/map/MapView';
import { RouteList } from '@/features/route-list/RouteList';
import { Timeline } from '@/features/timeline/Timeline';
import { TripControls } from '@/features/trip-control/TripControls';
import { TripForm } from '@/features/trip-form/TripForm';
import { useHourlyRefresh } from '@/hooks/useHourlyRefresh';
import { useLiveClock } from '@/hooks/useLiveClock';
import { usePositionFeed } from '@/hooks/usePositionFeed';
import { useTripCommands } from '@/hooks/useTripCommands';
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
  const [routesOpen, setRoutesOpen] = useState(false);

  // The viewed route: one the driver clicked (a route or an offered alternative), else the one
  // being driven, else the recommended one.
  const activeRoute = useMemo(() => {
    if (!trip) return null;
    const all = [...trip.routes, ...trip.alternatives];
    const id =
      viewedRouteId ?? trip.selectedRouteId ?? trip.recommendation.routeId ?? trip.routes[0]?.id;
    return all.find((r) => r.id === id) ?? trip.routes[0] ?? null;
  }, [trip, viewedRouteId]);

  const range = useMemo<TimelineRange | null>(
    () =>
      trip && activeRoute
        ? { startMs: trip.startMs, endMs: Math.max(trip.startMs + 60_000, activeRoute.arrivalMs) }
        : null,
    [trip, activeRoute],
  );

  // Driver commands and the background feed keep separate pending states; the feed waits while
  // either is in flight, so a report never races a resume (the server refuses a stale one anyway).
  const commands = useTripCommands(trip);
  const feed = useTripCommands(trip);
  const busy = feed.pending || commands.pending;
  const gpsError = usePositionFeed(trip, feed.send, busy);
  useHourlyRefresh(trip, feed.send, busy);
  useLiveClock(trip);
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
        <main className="grid items-start gap-5 md:grid-cols-[320px_minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)]">
          <section aria-label="Route options" className="flex min-w-0 flex-col gap-3">
            {plan.isPending && (
              <Panel className="px-4 py-6">
                <Spinner label="Planning routes and checking the weather…" />
              </Panel>
            )}
            {!plan.isPending && trip && activeRoute && (
              <>
                <TripControls
                  trip={trip}
                  viewedRoute={activeRoute}
                  rules={rules}
                  send={commands.send}
                  pending={commands.pending}
                  error={commands.error}
                  gpsError={gpsError}
                />
                {/* On phones the route cards fold away so the map follows the controls (T092). */}
                <button
                  type="button"
                  aria-expanded={routesOpen}
                  aria-controls="route-list"
                  onClick={() => setRoutesOpen(!routesOpen)}
                  className="h-10 cursor-pointer rounded-lg border border-line-2 text-[13px] text-text md:hidden"
                >
                  {routesOpen ? 'Hide routes' : `Show ${trip.routes.length} routes and why`}
                </button>
                <div
                  id="route-list"
                  className={`${routesOpen ? 'flex' : 'hidden'} flex-col gap-3 md:flex`}
                >
                  <RouteList trip={trip} rules={rules} activeRouteId={activeRoute.id} />
                </div>
              </>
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

          <section
            aria-label="Map and timeline"
            className="flex min-w-0 flex-[999_1_560px] flex-col gap-3"
          >
            <MapToolbar rules={rules} intervalMiles={trip?.intervalMiles ?? null} />
            <MapView trip={trip} activeRoute={activeRoute} rules={rules} range={range} />
            {trip && range && (
              <Timeline
                range={range}
                forecastLimitMs={trip.forecastLimitMs}
                forecastLimitMile={trip.forecastLimitMile}
                pauses={trip.pauses}
              />
            )}
            {activeRoute && <CheckpointTable route={activeRoute} rules={rules} />}
          </section>
        </main>
      )}
    </div>
  );
}
