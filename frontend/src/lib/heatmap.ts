/**
 * Heatmap decoding and frame rendering (research.md R6).
 * Bytes -> one RGBA image per hour, pre-rendered once so the timeline only swaps images.
 */
import type { HeatmapDTO, HeatVariable, RiskLevelValue, RiskRulesDTO } from '@/api/types';
import { valueLookup } from '@/lib/heatScale';
import { smoothFrame } from '@/lib/heatSmooth';
import { heatPalette, type Rgba } from '@/lib/riskLevels';

export const NO_DATA = 255;
const HOUR_MS = 3_600_000;

export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Grid indexes (row-major, row 0 = south) of the cells inside the corridor mask. */
export function maskedCells(mask: Uint8Array, rows: number, cols: number): number[] {
  const cells: number[] = [];
  for (let k = 0; k < rows * cols; k++) {
    if ((mask[k >> 3]! >> (k & 7)) & 1) cells.push(k);
  }
  return cells;
}

export interface DecodedHeatmap {
  /** when its weather update was issued; picks which heatmap a time uses (FR-023) */
  issuedMs: number;
  framesStartMs: number;
  hours: number;
  rows: number;
  cols: number;
  bounds: [number, number, number, number];
  cells: number[];
  layers: Record<HeatVariable, { bytes: Uint8Array; scale: number; offset: number }>;
}

export function decodeHeatmap(dto: HeatmapDTO, issuedMs: number): DecodedHeatmap {
  const { rows, cols, west, south, east, north } = dto.grid;
  const decodeLayer = (v: HeatVariable) => ({
    bytes: decodeBase64(dto.layers[v].data),
    scale: dto.layers[v].scale,
    offset: dto.layers[v].offset,
  });
  return {
    issuedMs,
    framesStartMs: Date.parse(dto.frames_start),
    hours: dto.hours,
    rows,
    cols,
    bounds: [west, south, east, north],
    cells: maskedCells(decodeBase64(dto.mask), rows, cols),
    layers: {
      risk: decodeLayer('risk'),
      wind: decodeLayer('wind'),
      rain: decodeLayer('rain'),
      snow: decodeLayer('snow'),
    },
  };
}

/**
 * The heatmap a time uses (FR-023): the latest update issued at or before it, so the past keeps
 * the forecast the driver had then and the future uses the newest. `heatmaps` is oldest first.
 */
export function heatmapFor<T extends { issuedMs: number }>(
  heatmaps: T[],
  timeMs: number,
): T | null {
  let chosen: T | null = heatmaps[0] ?? null;
  for (const h of heatmaps) if (h.issuedMs <= timeMs) chosen = h;
  return chosen;
}

/** Hour frame for a time, or null when the time is outside the forecast (FR-025i). */
export function frameIndexAt(heatmap: DecodedHeatmap, timeMs: number): number | null {
  const index = Math.floor((timeMs - heatmap.framesStartMs) / HOUR_MS);
  return index >= 0 && index < heatmap.hours ? index : null;
}

/** Pixel color for every byte of the chosen layer; null = nothing drawn (no data). */
function colorLookup(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
  rules: RiskRulesDTO,
): (Rgba | null)[] {
  const { scale, offset } = heatmap.layers[variable];
  if (variable !== 'risk') return valueLookup(rules, variable, scale, offset);
  const palette = heatPalette(rules); // Low is a faint tint: worse levels stand out
  return Array.from({ length: 256 }, (_, byte) =>
    byte >= 1 && byte <= 5 ? palette[byte as RiskLevelValue] : null,
  );
}

/** RGBA pixels (top row = north) for one frame. */
export function frameRgba(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
  frame: number,
  rules: RiskRulesDTO,
  lookup: (Rgba | null)[] = colorLookup(heatmap, variable, rules),
): Uint8ClampedArray<ArrayBuffer> {
  const { rows, cols, cells } = heatmap;
  const { bytes } = heatmap.layers[variable];
  const pixels = new Uint8ClampedArray(new ArrayBuffer(rows * cols * 4));
  const base = frame * cells.length;
  cells.forEach((k, c) => {
    const color = lookup[bytes[base + c]!];
    if (!color) return;
    const row = Math.floor(k / cols);
    const col = k % cols;
    pixels.set(color, ((rows - 1 - row) * cols + col) * 4);
  });
  return pixels;
}

/** The largest value of a layer in one frame (its units), or null when the frame has no data. */
export function frameMax(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
  frame: number,
): number | null {
  const { bytes, scale, offset } = heatmap.layers[variable];
  const count = heatmap.cells.length;
  let max: number | null = null;
  for (let c = frame * count; c < (frame + 1) * count; c++) {
    const byte = bytes[c]!;
    if (byte !== NO_DATA) max = Math.max(max ?? -Infinity, byte * scale + offset);
  }
  return max;
}

/** The hour with the most of a variable over the whole forecast; null when it never goes above 0. */
export function peakHour(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
): { timeMs: number; value: number } | null {
  let best: { timeMs: number; value: number } | null = null;
  for (let h = 0; h < heatmap.hours; h++) {
    const value = frameMax(heatmap, variable, h);
    if (value !== null && value > 0 && (best === null || value > best.value)) {
      best = { timeMs: heatmap.framesStartMs + h * HOUR_MS, value };
    }
  }
  return best;
}

/** Pre-renders every hour, smoothed, into a canvas. Returns [] where canvas is unavailable (tests). */
export function renderFrames(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
  rules: RiskRulesDTO,
): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  const lookup = colorLookup(heatmap, variable, rules);
  for (let h = 0; h < heatmap.hours; h++) {
    const { pixels, width, height } = smoothFrame(
      frameRgba(heatmap, variable, h, rules, lookup),
      heatmap.rows,
      heatmap.cols,
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
    frames.push(canvas);
  }
  return frames;
}
