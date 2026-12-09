import { useCallback, useMemo, useState } from 'react';

import { ErrorBanner } from '@/components/ErrorBanner';
import { Panel } from '@/components/Panel';
import { Spinner } from '@/components/Spinner';
import { CheckpointTable } from '@/features/checkpoints/CheckpointTable';
import { MapToolbar } from '@/features/map/MapToolbar';
import { MapView } from '@/features/map/MapView';
import { RouteList } from '@/features/route-list/RouteList';
import { TripControls } from '@/features/trip-control/TripControls';
import { TripForm } from '@/features/trip-form/TripForm';
import { useHourlyRefresh } from '@/hooks/useHourlyRefresh';
import { useLiveClock } from '@/hooks/useLiveClock';
import { usePositionFeed } from '@/hooks/usePositionFeed';
import { useTripCommands } from '@/hooks/useTripCommands';
import { useSavedTripId } from '@/hooks/useSavedTripId';
import { usePlanTrip, useRiskRules, useTrip } from '@/hooks/useTripQueries';
import type { TimelineRange } from '@/lib/timeline';
import { useMapUiStore } from '@/state/mapUiStore';

import { onTheRoad, usePlannerPanel } from './plannerPanel';

export function PlannerPage() {
  const [tripId, setTripId] = useSavedTripId();
  const forgetTrip = useCallback(() => setTripId(null), [setTripId]);
  const plan = usePlanTrip(setTripId);
  const trip = useTrip(tripId, forgetTrip);
  const { data: rules, error: rulesError } = useRiskRules();
  const viewedRouteId = useMapUiStore((s) => s.viewedRouteId);
  const [routesOpen, setRoutesOpen] = useState(false);
  // The form no longer matches the planned trip: its routes are out of date until planned again.
  const [formEdited, setFormEdited] = useState(false);
  const outdated = formEdited && trip?.status === 'planned';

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

  // On the road the planner slides away to the left and the driving controls float on the map.
  const driving = trip !== null && onTheRoad(trip.status);
  const panel = usePlannerPanel(trip?.id ?? null, driving);

  const controls =
    trip && activeRoute && rules ? (
      <TripControls
        trip={trip}
        viewedRoute={activeRoute}
        rules={rules}
        send={commands.send}
        pending={commands.pending}
        error={commands.error}
        gpsError={gpsError}
        floating={driving}
        outdated={outdated}
      />
    ) : null;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside
        aria-label="Route planner"
        className={`relative flex-none border-line md:sticky md:top-0 md:h-dvh md:border-r md:transition-[width] md:duration-300 ${
          panel.open ? 'md:w-[380px]' : 'md:w-12'
        }`}
      >
        {/* One h1 on the page: the visible one while open, a hidden one while folded. */}
        {!panel.open && <h1 className="sr-only">Route planner</h1>}
        {!panel.open && (
          <button
            type="button"
            aria-expanded={false}
            aria-controls="planner-panel"
            onClick={panel.toggle}
            title="Open route planner"
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 border-b border-line bg-panel text-[13px] text-text md:h-full md:flex-col md:border-b-0 md:bg-transparent md:hover:bg-panel"
          >
            <span aria-hidden="true">›</span>
            <span className="md:[writing-mode:vertical-rl]">Open route planner</span>
          </button>
        )}
        <div
          id="planner-panel"
          className={`flex-col gap-4 overflow-y-auto px-5 pt-5 pb-8 md:h-full md:w-[380px] ${
            panel.open ? 'flex' : 'hidden'
          }`}
        >
          <header className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-xs tracking-[.12em] text-muted uppercase">
                Weather-aware truck routing
              </span>
              {panel.open && <h1 className="text-[22px] font-semibold">Route planner</h1>}
            </div>
            {driving && (
              <button
                type="button"
                aria-expanded={true}
                aria-controls="planner-panel"
                aria-label="Hide route planner"
                onClick={panel.toggle}
                className="flex size-9 flex-none cursor-pointer items-center justify-center rounded-lg border border-line-2 text-text hover:bg-raised"
              >
                <span aria-hidden="true">‹</span>
              </button>
            )}
          </header>

          <TripForm
            key={trip?.id ?? 'new'}
            trip={trip}
            onEdited={setFormEdited}
            onSubmit={(req) => plan.mutate(req)}
            submitting={plan.isPending}
          />
          {plan.error && <ErrorBanner message={plan.error.message} />}
          {rulesError && <ErrorBanner message="Could not load the risk rules." />}

          {plan.isPending && (
            <Panel className="px-4 py-6">
              <Spinner label="Planning routes and checking the weather…" />
            </Panel>
          )}
          {!plan.isPending && trip && activeRoute && rules && (
            <section aria-label="Route options" className="flex flex-col gap-3">
              {outdated && (
                <p
                  role="status"
                  className="rounded-lg border border-[#C9A13B] bg-[#241E10] px-3 py-2 text-[13px] text-[#F3C969]"
                >
                  You changed the trip details. These routes are for the trip as planned before:
                  press <b>Plan route</b> to update them.
                </p>
              )}
              {!driving && controls}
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
                className={`${routesOpen ? 'flex' : 'hidden'} flex-col gap-3 md:flex ${
                  outdated ? 'opacity-50' : ''
                }`}
              >
                <RouteList trip={trip} rules={rules} activeRouteId={activeRoute.id} />
              </div>
            </section>
          )}
          {!plan.isPending && !trip && (
            <Panel className="flex flex-col gap-2 px-4 py-5">
              <h2 className="text-[15px] font-semibold">No trip yet</h2>
              <p className="text-soft">
                Enter origin, destination, departure and load, then press <b>Plan route</b>. You get
                3 routes ranked by weather risk at the time the truck reaches each point.
              </p>
            </Panel>
          )}
        </div>
      </aside>

      {rules && (
        <main className="flex min-w-0 flex-1 flex-col gap-3 px-5 pt-5 pb-8">
          <MapToolbar rules={rules} intervalMiles={trip?.intervalMiles ?? null} />
          <section aria-label="Map and checkpoints" className="flex flex-col gap-3">
            <div className="relative flex flex-col gap-3 md:block">
              {driving && controls}
              <MapView
                trip={trip}
                activeRoute={activeRoute}
                rules={rules}
                range={range}
                controlsFloating={driving}
              />
            </div>
            {activeRoute && <CheckpointTable route={activeRoute} rules={rules} />}
          </section>
        </main>
      )}
    </div>
  );
}
