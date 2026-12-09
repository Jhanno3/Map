import type { MapboxOverlay } from '@deck.gl/mapbox';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Map, type MapRef } from 'react-map-gl/maplibre';

import type { RiskRulesDTO } from '@/api/types';
import { useHeatmaps } from '@/hooks/useTripQueries';
import { boundsOf } from '@/lib/geo';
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
import { MissingImages } from './MissingImages';
import { truckOnMap } from './truckOnMap';

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const US_VIEW = { longitude: -98.5, latitude: 38.5, zoom: 3.6 };
const FIT_PADDING = { top: 56, bottom: 56, left: 32, right: 32 }; // top/bottom clear the map note
/** the floating trip-controls card (320 px) plus its margin, kept clear when framing the trip */
const FLOATING_CARD_PX = 340;
/** the planner panel's slide; the map is framed again once it has its new size */
const PANEL_SLIDE_MS = 320;

interface MapViewProps {
  trip: TripView | null;
  activeRoute: RouteView | null;
  rules: RiskRulesDTO;
  range: TimelineRange | null;
  /** the trip controls float over the top-left corner: frame the trip clear of them, and put
   * the note at the bottom */
  controlsFloating?: boolean;
}

export function MapView({
  trip,
  activeRoute,
  rules,
  range,
  controlsFloating = false,
}: MapViewProps) {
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
      const truck = truckOnMap(staticInput.trip);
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

  // Frame the routes snugly (the heatmap reaches past them and stays visible around the edges).
  // Only when that outline changes, or the layout around the map does: never on a position
  // report, which would undo the driver's own pan and zoom.
  const paths = trip ? trip.routes.map((r) => r.path) : [];
  const [[west, south], [east, north]] = paths.length
    ? boundsOf(paths)
    : [
        [0, 0],
        [0, 0],
      ];
  const hasTrip = trip !== null;
  useEffect(() => {
    if (!hasTrip) return undefined;
    const fit = () => {
      const map = mapRef.current;
      if (!map) return;
      map.resize();
      const wide =
        typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches;
      const padding =
        controlsFloating && wide
          ? { ...FIT_PADDING, left: FIT_PADDING.left + FLOATING_CARD_PX }
          : FIT_PADDING;
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding, duration: 800 },
      );
    };
    const id = window.setTimeout(fit, PANEL_SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [hasTrip, west, south, east, north, controlsFloating]);

  // A hovered checkpoint shows its popup; leaving it goes back to the clicked one.
  const popupIndex = hoveredCheckpoint ?? selectedCheckpoint;
  const popupCheckpoint =
    activeRoute && popupIndex !== null ? activeRoute.checkpoints[popupIndex] : undefined;

  return (
    <div className="relative h-[clamp(320px,calc(100dvh-250px),1100px)] w-full overflow-hidden rounded-[14px] border border-line bg-[#141A21]">
      <Map
        ref={mapRef}
        mapStyle={MAP_STYLE}
        initialViewState={US_VIEW}
        attributionControl={{ compact: true }}
        cursor={pointer ? 'pointer' : 'grab'}
        style={{ position: 'absolute', inset: 0 }}
      >
        <MissingImages />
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
        <MapNote
          range={range}
          heatmaps={heatmaps}
          showHeatmap={showHeatmap}
          atBottom={controlsFloating}
        />
      ) : (
        <div className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-1.5rem)] rounded-lg bg-bg/85 px-2.5 py-2 text-xs text-soft">
          Plan a trip to see routes, checkpoints and the weather heatmap.
        </div>
      )}
    </div>
  );
}
