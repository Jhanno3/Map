import { borderFade, FEATHER_START, smoothFrame, upscaleFactor } from '@/lib/heatSmooth';

/** A rows x cols frame where every cell has the same RGBA. */
const solid = (rows: number, cols: number, rgba: number[]) =>
  new Uint8ClampedArray(Array.from({ length: rows * cols }, () => rgba).flat());

const alphaAt = (f: ReturnType<typeof smoothFrame>, x: number, y: number) =>
  f.pixels[(y * f.width + x) * 4 + 3]!;

describe('smoothFrame (soft heatmap)', () => {
  it('draws larger than one pixel per cell, up to a cap', () => {
    expect(upscaleFactor(13, 15)).toBe(11);
    expect(upscaleFactor(2, 3)).toBe(16);
    const f = smoothFrame(solid(13, 15, [50, 100, 200, 200]), 13, 15);
    expect([f.width, f.height]).toEqual([15 * 11, 13 * 11]);
  });

  it('fades to nothing at the border and keeps the middle', () => {
    const f = smoothFrame(solid(10, 10, [50, 100, 200, 200]), 10, 10, 8);
    const mid = f.width / 2;
    expect(alphaAt(f, mid, mid)).toBe(200);
    expect(alphaAt(f, 0, 0)).toBe(0); // a corner: no square edge
    expect(alphaAt(f, 0, mid)).toBeLessThan(10); // the edge itself
    expect(alphaAt(f, mid / 2, mid)).toBeGreaterThan(alphaAt(f, 2, mid)); // a gradual fade
  });

  it('only fades past the start of the border band', () => {
    expect(borderFade(0, 0)).toBe(1);
    expect(borderFade(FEATHER_START - 0.01, 0)).toBe(1);
    expect(borderFade(1, 0)).toBe(0);
    expect(borderFade(0.85, 0)).toBeGreaterThan(0);
    expect(borderFade(0.85, 0)).toBeLessThan(1);
  });

  it('blends colors between cells without darkening next to empty cells', () => {
    // left cell blue, right cell transparent: the blend keeps blue's color, only alpha drops
    const cells = new Uint8ClampedArray([0, 0, 255, 255, 0, 0, 0, 0]);
    const f = smoothFrame(cells, 1, 2, 8);
    const row = 0;
    const between = (row * f.width + 8) * 4; // halfway between the two cell centers
    expect(f.pixels[between + 2]).toBe(255);
    expect(f.pixels[between + 3]).toBeGreaterThan(0);
    expect(f.pixels[between + 3]).toBeLessThan(255);
  });
});
