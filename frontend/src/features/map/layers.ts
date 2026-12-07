/**
 * deck.gl layers for the map. Pure builders: the static part comes from React (trip, selection,
 * heatmap frames), the time part from the timeline store on every tick (Constitution IV).
 */
import type { Layer } from '@deck.gl/core';
import { BitmapLayer, PathLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';

import type { RiskRulesDTO } from '@/api/types';
import { type LngLat, METERS_PER_MILE, pointAtMeters } from '@/lib/geo';
import { type DecodedHeatmap, frameIndexAt } from '@/lib/heatmap';
import { metersAtTime } from '@/lib/progress';
import { hexToRgb, levelColor } from '@/lib/riskLevels';
import type { CheckpointView, RouteView, SegmentView, TripView } from '@/mappers/tripMapper';

type Rgba = [number, number, number, number];
const rgb = (hex: string, alpha = 255): Rgba => [...hexToRgb(hex), alpha];

const BG: Rgba = [14, 18, 23, 255];
const TEXT: Rgba = [230, 235, 240, 255];
const ACCENT = '#4FB3D9';
const SHADOW = '#F3C969';
const FONT = 'IBM Plex Sans, system-ui, sans-serif';

export interface StaticLayerInput {
  trip: TripView;
  activeRoute: RouteView;
  rules: RiskRulesDTO;
  selectedCheckpoint: number | null;
  onPickCheckpoint: (index: number) => void;
  heatmap: DecodedHeatmap | null;
  heatFrames: HTMLCanvasElement[] | null;
}

export interface TimeLayerInput {
  timeMs: number;
  isLive: boolean;
}

interface Label {
  position: LngLat;
  text: string;
}

function routeLayers(trip: TripView, active: RouteView, rules: RiskRulesDTO): Layer[] {
  const others = trip.routes.filter((r) => r.id !== active.id);
  return [
    new PathLayer<RouteView>({
      id: 'routes-other',
      data: others,
      getPath: (r) => r.path,
      getColor: (r) => rgb(r.color, 115),
      getWidth: 3,
      widthUnits: 'pixels',
      jointRounded: true,
      capRounded: true,
    }),
    new PathLayer<RouteView>({
      id: 'route-active-casing',
      data: [active],
      getPath: (r) => r.path,
      getColor: BG,
      getWidth: 9,
      widthUnits: 'pixels',
      jointRounded: true,
      capRounded: true,
    }),
    new PathLayer<SegmentView>({
      id: 'route-active-risk',
      data: active.segments,
      getPath: (s) => s.path,
      getColor: (s) => rgb(levelColor(rules, s.level)),
      getWidth: 5,
      widthUnits: 'pixels',
      jointRounded: true,
      capRounded: true,
    }),
  ];
}

function checkpointLayer(input: StaticLayerInput): Layer {
  const { activeRoute, rules, selectedCheckpoint, onPickCheckpoint, trip } = input;
  const small = trip.intervalMiles <= 10;
  return new ScatterplotLayer<CheckpointView>({
    id: 'checkpoints',
    data: activeRoute.checkpoints,
    getPosition: (c) => c.position,
    getFillColor: (c) => rgb(levelColor(rules, c.level)),
    getLineColor: (c) => (c.index === selectedCheckpoint ? TEXT : BG),
    getRadius: (c) => (c.index === selectedCheckpoint ? 9 : small ? 5 : 6.5),
    radiusUnits: 'pixels',
    stroked: true,
    lineWidthUnits: 'pixels',
    getLineWidth: 2,
    pickable: true,
    autoHighlight: true,
    highlightColor: [255, 255, 255, 70],
    onClick: (info) => {
      if (info.object) onPickCheckpoint(info.object.index);
      return true;
    },
    updateTriggers: { getRadius: selectedCheckpoint, getLineColor: selectedCheckpoint },
  });
}

function placeLayers(trip: TripView): Layer[] {
  const places: Label[] = [
    { position: trip.origin, text: trip.originLabel },
    { position: trip.destination, text: trip.destinationLabel },
  ];
  return [
    new ScatterplotLayer<Label>({
      id: 'places',
      data: places,
      getPosition: (p) => p.position,
      getFillColor: TEXT,
      getLineColor: BG,
      getRadius: 6,
      radiusUnits: 'pixels',
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 3,
    }),
    new TextLayer<Label>({
      id: 'place-labels',
      data: places,
      getPosition: (p) => p.position,
      getText: (p) => p.text,
      getColor: TEXT,
      getSize: 12,
      getPixelOffset: [0, 18],
      fontFamily: FONT,
      fontWeight: 600,
      outlineWidth: 2,
      outlineColor: BG,
      fontSettings: { sdf: true },
      characterSet: 'auto',
    }),
  ];
}

function truckLabel(
  position: LngLat,
  text: string,
  color: string,
  id: string,
  alpha: number,
): Layer {
  return new TextLayer<Label>({
    id,
    data: [{ position, text }],
    getPosition: (p) => p.position,
    getText: (p) => p.text,
    getColor: BG,
    getSize: 11,
    fontFamily: FONT,
    fontWeight: 600,
    characterSet: 'auto',
    background: true,
    getBackgroundColor: rgb(color, alpha),
    backgroundPadding: [7, 3, 7, 3],
    getPixelOffset: [0, -20],
  });
}

/** Expected position of the truck on the viewed route at `timeMs` (FR-025c). */
export function shadowPosition(
  route: RouteView,
  timeMs: number,
): { position: LngLat; mile: number } {
  const meters = metersAtTime(route.knots, timeMs);
  return {
    position: pointAtMeters(route.path, route.cumMeters, meters),
    mile: meters / METERS_PER_MILE,
  };
}

function heatmapLayer(input: StaticLayerInput, time: TimeLayerInput): Layer[] {
  const { heatmap, heatFrames } = input;
  if (!heatmap || !heatFrames) return [];
  const frame = frameIndexAt(heatmap, time.timeMs);
  const image = frame === null ? undefined : heatFrames[frame];
  return image ? [new BitmapLayer({ id: 'heatmap', bounds: heatmap.bounds, image })] : [];
}

function truckLayers(input: StaticLayerInput, time: TimeLayerInput): Layer[] {
  const { trip, activeRoute } = input;
  const layers: Layer[] = [
    truckLabel(
      trip.truckPosition,
      `Truck · mi ${Math.round(trip.progressMiles)}`,
      ACCENT,
      'truck-real',
      255,
    ),
  ];
  if (time.isLive) return layers;
  const shadow = shadowPosition(activeRoute, time.timeMs);
  layers.push(
    new ScatterplotLayer<Label>({
      id: 'truck-shadow-dot',
      data: [{ position: shadow.position, text: '' }],
      getPosition: (p) => p.position,
      getFillColor: rgb(SHADOW, 220),
      getLineColor: BG,
      getRadius: 7,
      radiusUnits: 'pixels',
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 2,
    }),
    truckLabel(
      shadow.position,
      `Shadow · mi ${Math.round(shadow.mile)}`,
      SHADOW,
      'truck-shadow',
      200,
    ),
  );
  return layers;
}

/** All layers, bottom to top: heatmap, routes, checkpoints, places, trucks. */
export function buildLayers(input: StaticLayerInput, time: TimeLayerInput): Layer[] {
  return [
    ...heatmapLayer(input, time),
    ...routeLayers(input.trip, input.activeRoute, input.rules),
    checkpointLayer(input),
    ...placeLayers(input.trip),
    ...truckLayers(input, time),
  ];
}
