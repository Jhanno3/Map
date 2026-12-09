/**
 * deck.gl layers for the map. Pure builders: the static part comes from React (trip, selection,
 * heatmap frames), the time part from the timeline store on every tick (Constitution IV).
 */
import type { Layer } from '@deck.gl/core';
import { PathStyleExtension, type PathStyleExtensionProps } from '@deck.gl/extensions';
import { BitmapLayer, IconLayer, PathLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';

import type { RiskRulesDTO } from '@/api/types';
import { type LngLat, METERS_PER_MILE, pointAtMeters } from '@/lib/geo';
import { type DecodedHeatmap, frameIndexAt, heatmapFor } from '@/lib/heatmap';
import { metersAtTime } from '@/lib/progress';
import { hexToRgb, levelColor } from '@/lib/riskLevels';
import type { CheckpointView, RouteView, SegmentView, TripView } from '@/mappers/tripMapper';

import { TRUCK_ICON, TRUCK_SIZE_PX } from './truckIcon';

type Rgba = [number, number, number, number];
const rgb = (hex: string, alpha = 255): Rgba => [...hexToRgb(hex), alpha];

const BG: Rgba = [14, 18, 23, 255];
const TEXT: Rgba = [230, 235, 240, 255];
const ACCENT = '#4FB3D9';
const SHADOW = '#F3C969';
const FONT = 'IBM Plex Sans, system-ui, sans-serif';
/** Ineligible routes (any No Travel mile) are dashed; dash and gap are in line widths. */
const DASH: [number, number] = [2.5, 2];
const SOLID: [number, number] = [0, 0];
/** Alternatives offered after a resume (FR-032) are dotted until the driver picks one. */
const DOTS: [number, number] = [0.6, 1.6];
const dashed = new PathStyleExtension({ dash: true });

export interface StaticLayerInput {
  trip: TripView;
  activeRoute: RouteView;
  rules: RiskRulesDTO;
  selectedCheckpoint: number | null;
  onPickCheckpoint: (index: number) => void;
  /** hovering a checkpoint opens its popup too (spec US2 scenario 3); null = left it */
  onHoverCheckpoint: (index: number | null) => void;
  onPickRoute: (id: string) => void;
  /** one entry per weather update with a heatmap, oldest first; empty when the heatmap is off */
  heatmaps: HeatmapFrames[];
}

/** A weather update's heatmap with its hourly frames pre-rendered for the chosen variable. */
export interface HeatmapFrames {
  issuedMs: number;
  heatmap: DecodedHeatmap;
  frames: HTMLCanvasElement[];
}

export interface TimeLayerInput {
  timeMs: number;
  isLive: boolean;
  /** the truck on the route it drives (simulator or server position); else the server's point */
  truck?: TruckMarker;
}

export interface TruckMarker {
  position: LngLat;
  mile: number;
  /** degrees clockwise from north: the truck icon faces the road */
  heading: number;
}

interface Label {
  position: LngLat;
  text: string;
}

/**
 * The viewed route is drawn on top with its risk colors; the others are dimmed and clickable.
 * The recommended route stays brighter and wider even when another one is viewed (FR-021).
 */
function routeLayers(input: StaticLayerInput): Layer[] {
  const { trip, activeRoute: active, rules, onPickRoute } = input;
  // Recommended last so it draws over the other dimmed routes.
  const others = trip.routes
    .filter((r) => r.id !== active.id)
    .sort((a, b) => Number(a.isRecommended) - Number(b.isRecommended));
  const offered = trip.alternatives.filter((r) => r.id !== active.id);
  return [
    new PathLayer<RouteView, PathStyleExtensionProps<RouteView>>({
      id: 'routes-offered',
      data: offered,
      getPath: (r) => r.path,
      getColor: rgb('#E6EBF0', 170),
      getWidth: 3.5,
      widthUnits: 'pixels',
      capRounded: true,
      extensions: [dashed],
      getDashArray: DOTS,
      dashJustified: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 90],
      onClick: (info) => {
        if (info.object) onPickRoute(info.object.id);
        return true;
      },
    }),
    new PathLayer<RouteView, PathStyleExtensionProps<RouteView>>({
      id: 'routes-other',
      data: others,
      getPath: (r) => r.path,
      getColor: (r) => rgb(r.color, r.isRecommended ? 200 : 115),
      getWidth: (r) => (r.isRecommended ? 4.5 : 3),
      widthUnits: 'pixels',
      jointRounded: true,
      capRounded: true,
      extensions: [dashed],
      getDashArray: (r) => (r.eligible ? SOLID : DASH),
      dashJustified: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 90],
      onClick: (info) => {
        if (info.object) onPickRoute(info.object.id);
        return true;
      },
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
    new PathLayer<SegmentView, PathStyleExtensionProps<SegmentView>>({
      id: 'route-active-risk',
      data: active.segments,
      getPath: (s) => s.path,
      getColor: (s) => rgb(levelColor(rules, s.level)),
      getWidth: 5,
      widthUnits: 'pixels',
      jointRounded: true,
      capRounded: true,
      extensions: [dashed],
      getDashArray: active.eligible ? SOLID : DASH,
      dashJustified: true,
    }),
  ];
}

/** A ring around each checkpoint whose level changed in the latest update (FR-025j). */
function changedLayer(input: StaticLayerInput): Layer {
  const small = input.trip.intervalMiles <= 10;
  return new ScatterplotLayer<CheckpointView>({
    id: 'checkpoints-changed',
    data: input.activeRoute.checkpoints.filter((c) => c.changed),
    getPosition: (c) => c.position,
    filled: false,
    stroked: true,
    getLineColor: rgb('#FFFFFF', 230),
    getRadius: small ? 9 : 11,
    radiusUnits: 'pixels',
    lineWidthUnits: 'pixels',
    getLineWidth: 2,
  });
}

function checkpointLayer(input: StaticLayerInput): Layer {
  const { activeRoute, rules, selectedCheckpoint, onPickCheckpoint, onHoverCheckpoint, trip } =
    input;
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
    onHover: (info) => {
      onHoverCheckpoint(info.object?.index ?? null);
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
      getPixelOffset: [0, 20],
      fontFamily: FONT,
      fontWeight: 600,
      characterSet: 'auto',
      // a dark pill: it covers the basemap's own name for the city instead of mixing with it
      background: true,
      getBackgroundColor: rgb('#0E1217', 235),
      getBorderColor: rgb('#3A4654'),
      getBorderWidth: 1,
      backgroundPadding: [6, 2, 6, 2],
    }),
  ];
}

function truckLabel(
  position: LngLat,
  text: string,
  color: string,
  id: string,
  alpha: number,
  offsetY = -20,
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
    getPixelOffset: [0, offsetY],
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
  const chosen = heatmapFor(input.heatmaps, time.timeMs);
  if (!chosen) return [];
  const { heatmap, frames } = chosen;
  const frame = frameIndexAt(heatmap, time.timeMs);
  const image = frame === null ? undefined : frames[frame];
  if (!image) return [];
  // One pixel per cell, blended between neighbours when drawn larger (research.md R6).
  const smooth = { minFilter: 'linear', magFilter: 'linear' } as const;
  return [
    new BitmapLayer({ id: 'heatmap', bounds: heatmap.bounds, image, textureParameters: smooth }),
  ];
}

function truckLayers(input: StaticLayerInput, time: TimeLayerInput): Layer[] {
  const { trip, activeRoute } = input;
  const real = time.truck ?? { position: trip.truckPosition, mile: trip.progressMiles, heading: 0 };
  const layers: Layer[] = [
    // Flat on the map (not a billboard), so it keeps facing the road when the map tilts or turns.
    new IconLayer<TruckMarker>({
      id: 'truck-icon',
      data: [real],
      getPosition: (t) => t.position,
      getIcon: () => TRUCK_ICON,
      getAngle: (t) => -t.heading, // deck.gl turns counter-clockwise; headings go clockwise
      getSize: TRUCK_SIZE_PX,
      sizeUnits: 'pixels',
      billboard: false,
      // SVG icons fail to decode as an ImageBitmap in Chromium; load them as an <img>.
      loadOptions: { image: { type: 'image' } },
      updateTriggers: { getAngle: real.heading },
    }),
    truckLabel(
      real.position,
      trip.status === 'planned'
        ? 'Truck · waiting to start'
        : `Truck · mi ${Math.round(real.mile)}`,
      ACCENT,
      'truck-real',
      255,
      -(TRUCK_SIZE_PX / 2 + 10),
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
    ...routeLayers(input),
    changedLayer(input),
    checkpointLayer(input),
    ...placeLayers(input.trip),
    ...truckLayers(input, time),
  ];
}
