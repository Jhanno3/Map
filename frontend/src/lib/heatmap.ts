/**
 * Heatmap decoding and frame rendering (research.md R6).
 * Bytes -> one RGBA image per hour, pre-rendered once so the timeline only swaps images.
 */
import type { HeatmapDTO, HeatVariable, RiskLevelValue, RiskRulesDTO } from '@/api/types';
import { bandsFor, heatPalette, levelForValue, type Rgba } from '@/lib/riskLevels';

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
  framesStartMs: number;
  hours: number;
  rows: number;
  cols: number;
  bounds: [number, number, number, number];
  cells: number[];
  layers: Record<HeatVariable, { bytes: Uint8Array; scale: number; offset: number }>;
}

export function decodeHeatmap(dto: HeatmapDTO): DecodedHeatmap {
  const { rows, cols, west, south, east, north } = dto.grid;
  const decodeLayer = (v: HeatVariable) => ({
    bytes: decodeBase64(dto.layers[v].data),
    scale: dto.layers[v].scale,
    offset: dto.layers[v].offset,
  });
  return {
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

/** Hour frame for a time, or null when the time is outside the forecast (FR-025i). */
export function frameIndexAt(heatmap: DecodedHeatmap, timeMs: number): number | null {
  const index = Math.floor((timeMs - heatmap.framesStartMs) / HOUR_MS);
  return index >= 0 && index < heatmap.hours ? index : null;
}

/** Level of one cell value for the chosen variable. */
function levelOf(
  rules: RiskRulesDTO,
  variable: HeatVariable,
  byte: number,
  scale: number,
  offset: number,
): RiskLevelValue | null {
  if (byte === NO_DATA) return null;
  if (variable === 'risk') return byte as RiskLevelValue;
  return levelForValue(bandsFor(rules, variable), byte * scale + offset);
}

/** RGBA pixels (top row = north) for one frame. */
export function frameRgba(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
  frame: number,
  rules: RiskRulesDTO,
): Uint8ClampedArray<ArrayBuffer> {
  const { rows, cols, cells } = heatmap;
  const { bytes, scale, offset } = heatmap.layers[variable];
  const palette = heatPalette(rules);
  const pixels = new Uint8ClampedArray(new ArrayBuffer(rows * cols * 4));
  const base = frame * cells.length;
  cells.forEach((k, c) => {
    const level = levelOf(rules, variable, bytes[base + c]!, scale, offset);
    if (level === null) return;
    const color: Rgba = palette[level];
    const row = Math.floor(k / cols);
    const col = k % cols;
    const p = ((rows - 1 - row) * cols + col) * 4;
    pixels.set(color, p);
  });
  return pixels;
}

/** Pre-renders every hour into a canvas. Returns [] where canvas is unavailable (tests). */
export function renderFrames(
  heatmap: DecodedHeatmap,
  variable: HeatVariable,
  rules: RiskRulesDTO,
): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  for (let h = 0; h < heatmap.hours; h++) {
    const canvas = document.createElement('canvas');
    canvas.width = heatmap.cols;
    canvas.height = heatmap.rows;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.putImageData(
      new ImageData(frameRgba(heatmap, variable, h, rules), heatmap.cols, heatmap.rows),
      0,
      0,
    );
    frames.push(canvas);
  }
  return frames;
}
