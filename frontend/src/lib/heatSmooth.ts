/**
 * Turns a heatmap frame of one pixel per cell into a soft image: colors blend smoothly between
 * cell centers (bilinear, on premultiplied alpha so transparent cells never darken their
 * neighbours) and fade out towards a rounded border, so the region never shows as a hard square.
 */

const TARGET_LONG_SIDE_PX = 160;
const MAX_FACTOR = 16;
/** The fade starts at this "radius" of a superellipse (1 = the image's edge) and ends at 1. */
export const FEATHER_START = 0.55;
const ROUNDNESS = 2.5; // superellipse exponent: 2 is an ellipse, higher is a rounder rectangle

export interface SmoothFrame {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

export function upscaleFactor(rows: number, cols: number): number {
  return Math.max(1, Math.min(MAX_FACTOR, Math.ceil(TARGET_LONG_SIDE_PX / Math.max(rows, cols))));
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** How much of a pixel survives the rounded border fade; (nx, ny) in -1..1 from the center. */
export function borderFade(nx: number, ny: number): number {
  const d = (Math.abs(nx) ** ROUNDNESS + Math.abs(ny) ** ROUNDNESS) ** (1 / ROUNDNESS);
  return 1 - smoothstep(FEATHER_START, 1, d);
}

/** `cells` is RGBA, one pixel per cell, top row first; the result keeps that orientation. */
export function smoothFrame(
  cells: Uint8ClampedArray,
  rows: number,
  cols: number,
  factor = upscaleFactor(rows, cols),
): SmoothFrame {
  const pre = new Float32Array(rows * cols * 4);
  for (let i = 0; i < rows * cols; i++) {
    const a = cells[i * 4 + 3]! / 255;
    pre[i * 4] = cells[i * 4]! * a;
    pre[i * 4 + 1] = cells[i * 4 + 1]! * a;
    pre[i * 4 + 2] = cells[i * 4 + 2]! * a;
    pre[i * 4 + 3] = a;
  }

  const width = cols * factor;
  const height = rows * factor;
  const pixels = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  const axis = (p: number, size: number) => {
    const g = Math.min(size - 1, Math.max(0, (p + 0.5) / factor - 0.5));
    const i0 = Math.floor(g);
    return [i0, Math.min(size - 1, i0 + 1), g - i0] as const;
  };

  for (let y = 0; y < height; y++) {
    const [r0, r1, ty] = axis(y, rows);
    const ny = ((y + 0.5) / height) * 2 - 1;
    for (let x = 0; x < width; x++) {
      const [c0, c1, tx] = axis(x, cols);
      const fade = borderFade(((x + 0.5) / width) * 2 - 1, ny);
      if (fade <= 0) continue;
      const i00 = (r0 * cols + c0) * 4;
      const i01 = (r0 * cols + c1) * 4;
      const i10 = (r1 * cols + c0) * 4;
      const i11 = (r1 * cols + c1) * 4;
      const mix = (k: number) => {
        const top = pre[i00 + k]! + (pre[i01 + k]! - pre[i00 + k]!) * tx;
        const bottom = pre[i10 + k]! + (pre[i11 + k]! - pre[i10 + k]!) * tx;
        return top + (bottom - top) * ty;
      };
      const a = mix(3);
      if (a <= 0) continue;
      const o = (y * width + x) * 4;
      pixels[o] = mix(0) / a;
      pixels[o + 1] = mix(1) / a;
      pixels[o + 2] = mix(2) / a;
      pixels[o + 3] = a * fade * 255;
    }
  }
  return { pixels, width, height };
}
