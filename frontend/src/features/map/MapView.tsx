import type { MapboxOverlay } from '@deck.gl/mapbox';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Map, type MapRef } from 'react-map-gl/maplibre';

import type { RiskRulesDTO } from '@/api/types';
import { drivenRoute } from '@/hooks/useTripCommands';
import { useHeatmaps } from '@/hooks/useTripQueries';
import { boundsOf, METERS_PER_MILE, pointAtMeters } from '@/lib/geo';
import { renderFrames } from '@/lib/heatmap';
import { livePoint, type TimelineRange } from '@/lib/timeline';
import type { RouteView, TripView } from '@/mappers/tripMapper';
import { useMapUiStore } from '@/state/mapUiStore';
import { useSimulatorStore } from '@/state/simulatorStore';
import { useTimelineStore } from '@/state/timelineStore';

import './maplibreSetup';

import { CheckpointPopup } from './CheckpointPopup';
import { DeckOverlay } from './DeckOverlay';
import { HeatScaleLegend } from './HeatScaleLegend';
import { buildLayers, type HeatmapFrames, type StaticLayerInput } from './layers';
import { MapNote } from './MapNote';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const US_VIEW = { longitude: -98.5, latitude: 38.5, zoom: 3.6 };
const FIT_PADDING = { top: 48, bottom: 64, left: 48, right: 48 };

/** The simulated truck on the route it drives, or undefined for a live trip (FR-034). */
function simulatedTruck(trip: TripView) {
  if (trip.clockMode !== 'simulated' || trip.status === 'planned') return undefined;
  const { tripId, sim } = useSimulatorStore.getState();
  const route = drivenRoute(trip);
  if (tripId !== trip.id || !sim || !route) return undefined;
  return {
    position: pointAtMeters(route.path, route.cumMeters, sim.meters),
    mile: sim.meters / METERS_PER_MILE,
  };
}

interface MapViewProps {
  trip: TripView | null;
  activeRoute: RouteView | null;
  rules: RiskRulesDTO;
  range: TimelineRange | null;
}

export function MapView({ trip, activeRoute, rules, range }: MapViewProps) {
  const mapRef = useRef<MapRef>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const selectedCheckpoint = useMapUiStore((s) => s.selectedCheckpoint);
  const showHeatmap = useMapUiStore((s) => s.showHeatmap);
  const heatVariable = useMapUiStore((s) => s.heatVariable);
  const selectCheckpoint = useMapUiStore((s) => s.selectCheckpoint);
  const viewRoute = useMapUiStore((s) => s.viewRoute);
  // Hover lives here, not in the layers' input, so moving the pointer never rebuilds layers.
  const [hoveredCheckpoint, setHoveredCheckpoint] = useState<number | null>(null);
  const [pointer, setPointer] = useState(false);
  const heatmaps = useHeatmaps(trip);

  // Pre-render all hourly frames once per heatmap/variable (research.md R6).
  const heatFrames = useMemo<HeatmapFrames[]>(
    () =>
      showHeatmap
        ? heatmaps.map((heatmap) => ({
            issuedMs: heatmap.issuedMs,
            heatmap,
            frames: renderFrames(heatmap, heatVariable, rules),
          }))
        : [],
    [heatmaps, showHeatmap, heatVariable, rules],
  );

  const staticInput = useMemo<StaticLayerInput | null>(
    () =>
      trip && activeRoute
        ? {
            trip,
            activeRoute,
            rules,
            selectedCheckpoint,
            onPickCheckpoint: selectCheckpoint,
            onHoverCheckpoint: setHoveredCheckpoint,
            onPickRoute: viewRoute,
            heatmaps: heatFrames,
          }
        : null,
    [trip, activeRoute, rules, selectedCheckpoint, selectCheckpoint, viewRoute, heatFrames],
  );

  // Time-dependent layers are pushed straight to deck.gl on every timeline change.
  useEffect(() => {
    const draw = () => {
      const overlay = overlayRef.current;
      if (!overlay) return;
      if (!staticInput || !range) {
        overlay.setProps({ layers: [] });
        return;
      }
      const { selectedMs, nowMs } = useTimelineStore.getState();
      const timeMs = selectedMs ?? livePoint(range, nowMs);
      const truck = simulatedTruck(staticInput.trip);
      overlay.setProps({
        layers: buildLayers(staticInput, {
          timeMs,
          isLive: selectedMs === null,
          ...(truck ? { truck } : {}),
        }),
      });
    };
    draw();
    const offTimeline = useTimelineStore.subscribe(draw);
    const offSimulator = useSimulatorStore.subscribe(draw);
    return () => {
      offTimeline();
      offSimulator();
    };
  }, [staticInput, range]);

  // Fit the whole trip, and once its heatmap arrives, the whole region the heatmap covers.
  const region = heatmaps.at(-1)?.bounds ?? null;
  useEffect(() => {
    if (!trip) return;
    const paths = trip.routes.map((r) => r.path);
    if (region)
      paths.push([
        [region[0], region[1]],
        [region[2], region[3]],
      ]);
    const [sw, ne] = boundsOf(paths);
    mapRef.current?.fitBounds([sw, ne], { padding: FIT_PADDING, duration: 800 });
  }, [trip, region]);

  // A hovered checkpoint shows its popup; leaving it goes back to the clicked one.
  const popupIndex = hoveredCheckpoint ?? selectedCheckpoint;
  const popupCheckpoint =
    activeRoute && popupIndex !== null ? activeRoute.checkpoints[popupIndex] : undefined;

  return (
    <div className="relative h-[clamp(300px,calc(100dvh-286px),760px)] w-full overflow-hidden rounded-[14px] border border-line bg-[#141A21]">
      <Map
        ref={mapRef}
        mapStyle={MAP_STYLE}
        initialViewState={US_VIEW}
        attributionControl={{ compact: true }}
        cursor={pointer ? 'pointer' : 'grab'}
        style={{ position: 'absolute', inset: 0 }}
      >
        <DeckOverlay overlayRef={overlayRef} onPointerOver={setPointer} />
        {popupCheckpoint && (
          <CheckpointPopup
            checkpoint={popupCheckpoint}
            rules={rules}
            onClose={() => {
              setHoveredCheckpoint(null);
              selectCheckpoint(null);
            }}
          />
        )}
      </Map>
      {trip && showHeatmap && heatVariable !== 'risk' && heatmaps.length > 0 && (
        <HeatScaleLegend rules={rules} variable={heatVariable} />
      )}
      {range ? (
        <MapNote range={range} heatmaps={heatmaps} showHeatmap={showHeatmap} />
      ) : (
        <div className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-1.5rem)] rounded-lg bg-bg/85 px-2.5 py-2 text-xs text-soft">
          Plan a trip to see routes, checkpoints and the weather heatmap.
        </div>
      )}
    </div>
  );
}
