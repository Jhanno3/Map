import { useState } from 'react';

import { Panel } from '@/components/Panel';
import { Segmented } from '@/components/Segmented';
import { simMotion } from '@/hooks/useLiveClock';
import { drivenRoute } from '@/hooks/useTripCommands';
import { formatClock } from '@/lib/format';
import { METERS_PER_MILE } from '@/lib/geo';
import { SIM_RATES, type SimRate } from '@/lib/simulator';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';

const RATE_LABELS: Record<SimRate, string> = { 1: '1×', 60: '1 min/s', 300: '5 min/s' };

/**
 * Simulated-position mode (FR-034): the trip clock's speed, "+1 h", and the truck, which can be
 * parked (to show auto-pause after an hour) or dragged to any mile (T088).
 */
export function SimulatorPanel({
  trip,
  collapsible = false,
}: {
  trip: TripView;
  /** in the floating card the panel can fold to its title row */
  collapsible?: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const sim = useSimulatorStore((s) => (s.tripId === trip.id ? s.sim : null));
  const { setRate, setFrozen, setParked, placeAt, advanceHour } = useSimulatorStore.getState();
  const route = drivenRoute(trip);
  if (!sim || !route) return null;
  const totalMeters = route.cumMeters.at(-1) ?? 0;
  const onRoad = trip.status !== 'planned';

  return (
    <Panel className="flex flex-col gap-3 px-4 py-3.5">
      <div className="flex items-center justify-between">
        <div role="heading" aria-level={2} className="text-[15px] font-semibold">
          {collapsible ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="simulator-body"
              onClick={() => setExpanded(!expanded)}
              className="flex cursor-pointer items-center gap-1.5"
            >
              <span aria-hidden="true" className="text-muted">
                {expanded ? '▾' : '▸'}
              </span>
              Simulator
            </button>
          ) : (
            'Simulator'
          )}
        </div>
        <span className="font-mono text-[13px] text-soft" aria-label="Simulated time">
          {formatClock(new Date(sim.simMs))}
        </span>
      </div>
      {expanded && (
        <div id="simulator-body" className="flex flex-col gap-3">
          <Segmented<SimRate>
            label="Clock"
            options={SIM_RATES.map((r) => ({ value: r, label: RATE_LABELS[r] }))}
            value={sim.rate}
            onChange={setRate}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="h-9 cursor-pointer rounded-lg border border-line-3 px-3 text-[13px]"
              onClick={() => setFrozen(!sim.frozen)}
            >
              {sim.frozen ? 'Run clock' : 'Stop clock'}
            </button>
            <button
              type="button"
              className="h-9 cursor-pointer rounded-lg border border-line-3 px-3 text-[13px]"
              onClick={() => advanceHour(simMotion(trip, sim.parked))}
            >
              +1 h
            </button>
            {onRoad && (
              <button
                type="button"
                className={`h-9 cursor-pointer rounded-lg border px-3 text-[13px] ${
                  sim.parked ? 'border-accent bg-accent text-bg' : 'border-line-3'
                }`}
                onClick={() => setParked(!sim.parked)}
              >
                {sim.parked ? 'Drive on' : 'Park truck'}
              </button>
            )}
          </div>
          {onRoad && (
            <label className="flex flex-col gap-1 text-xs text-muted">
              {sim.parked ? 'Truck parked at mile' : 'Truck at mile'}{' '}
              {Math.round(sim.meters / METERS_PER_MILE)}
              <input
                type="range"
                aria-label="Move the simulated truck"
                min={0}
                max={Math.round(totalMeters)}
                step={METERS_PER_MILE}
                value={Math.round(sim.meters)}
                onChange={(e) => placeAt(e.currentTarget.valueAsNumber, totalMeters)}
                className="accent-[#4FB3D9]"
              />
            </label>
          )}
          {sim.atLimit && (
            <p className="text-xs text-[#F3C969]">
              The clock stops here: weather forecasts only reach about two weeks ahead.
            </p>
          )}
          <p className="text-xs text-muted">
            {onRoad
              ? 'Park the truck and add 1 h to see auto-pause; drive on to resume it.'
              : `The truck waits at ${trip.originLabel} until you press Start trip.`}
          </p>
        </div>
      )}
    </Panel>
  );
}
