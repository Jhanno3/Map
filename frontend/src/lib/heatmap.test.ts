import {
  decodeBase64,
  decodeHeatmap,
  frameIndexAt,
  frameMax,
  frameRgba,
  heatmapFor,
  maskedCells,
  peakHour,
  renderFrames,
} from '@/lib/heatmap';
import { upscaleFactor } from '@/lib/heatSmooth';
import { heatmapDto, rules } from '@/test/fixtures';

describe('heatmap decoding', () => {
  it('decodes base64', () => {
    expect(Array.from(decodeBase64(btoa('\x01\x02\xff')))).toEqual([1, 2, 255]);
  });

  it('reads the mask bit by bit, least significant first', () => {
    // bits 0 and 3 of byte 0, bit 0 of byte 1 -> cells 0, 3, 8
    expect(maskedCells(new Uint8Array([0b1001, 0b1]), 3, 3)).toEqual([0, 3, 8]);
  });

  it('decodes the sample heatmap consistently', () => {
    const h = decodeHeatmap(heatmapDto, Date.parse(heatmapDto.frames_start));
    expect(h.hours).toBe(49);
    expect(h.layers.risk.bytes.length).toBe(49 * h.cells.length);
    expect(h.bounds[0]).toBeLessThan(h.bounds[2]);
  });

  it('uses the latest update issued at or before a time, the newest for the future (FR-023)', () => {
    const hour = 3_600_000;
    const updates = [{ issuedMs: 0 }, { issuedMs: 5 * hour }, { issuedMs: 9 * hour }];
    expect(heatmapFor(updates, 0)).toBe(updates[0]);
    expect(heatmapFor(updates, 6 * hour)).toBe(updates[1]);
    expect(heatmapFor(updates, 9 * hour)).toBe(updates[2]);
    expect(heatmapFor(updates, 40 * hour)).toBe(updates[2]);
    expect(heatmapFor(updates, -hour)).toBe(updates[0]); // before any update: the first one
    expect(heatmapFor([], 0)).toBeNull();
  });

  it('finds the frame for a time and returns null outside the forecast', () => {
    const h = decodeHeatmap(heatmapDto, Date.parse(heatmapDto.frames_start));
    expect(frameIndexAt(h, h.framesStartMs)).toBe(0);
    expect(frameIndexAt(h, h.framesStartMs + 2.5 * 3_600_000)).toBe(2);
    expect(frameIndexAt(h, h.framesStartMs - 1)).toBeNull();
    expect(frameIndexAt(h, h.framesStartMs + 49 * 3_600_000)).toBeNull();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('frameRgba', () => {
  const h = decodeHeatmap(heatmapDto, Date.parse(heatmapDto.frames_start));

  it.each(['risk', 'wind', 'rain', 'snow'] as const)(
    'paints only cells inside the mask (%s)',
    (v) => {
      const px = frameRgba(h, v, 10, rules);
      expect(px.length).toBe(h.rows * h.cols * 4);
      const painted = Array.from({ length: h.rows * h.cols }, (_, i) => px[i * 4 + 3]!).filter(
        (a) => a > 0,
      );
      expect(painted.length).toBeLessThanOrEqual(h.cells.length);
    },
  );

  it('flips rows so north is the top of the image', () => {
    const tiny = {
      ...h,
      rows: 2,
      cols: 1,
      cells: [0],
      layers: { ...h.layers, risk: { bytes: new Uint8Array([5]), scale: 1, offset: 0 } },
    };
    const px = frameRgba(tiny, 'risk', 0, rules);
    expect(px[3]).toBe(0); // top row (north) empty
    expect(px[7]).toBeGreaterThan(0); // bottom row (south) = cell 0
  });

  it('skips no-data cells', () => {
    const tiny = {
      ...h,
      rows: 1,
      cols: 1,
      cells: [0],
      layers: { ...h.layers, risk: { bytes: new Uint8Array([255]), scale: 1, offset: 0 } },
    };
    expect(Array.from(frameRgba(tiny, 'risk', 0, rules))).toEqual([0, 0, 0, 0]);
  });

  it('finds the largest value of a frame and the peak hour of the forecast', () => {
    const tiny = {
      ...h,
      hours: 3,
      cells: [0, 1],
      layers: {
        ...h.layers,
        rain: { bytes: new Uint8Array([0, 255, 5, 12, 0, 0]), scale: 0.01, offset: 0 },
      },
    };
    expect(frameMax(tiny, 'rain', 0)).toBe(0);
    expect(frameMax(tiny, 'rain', 1)).toBeCloseTo(0.12);
    expect(peakHour(tiny, 'rain')).toEqual({ timeMs: h.framesStartMs + 3_600_000, value: 0.12 });
    const dry = {
      ...tiny,
      layers: { ...tiny.layers, rain: { ...tiny.layers.rain, bytes: new Uint8Array(6) } },
    };
    expect(peakHour(dry, 'rain')).toBeNull();
    const empty = {
      ...tiny,
      layers: { ...tiny.layers, rain: { ...tiny.layers.rain, bytes: new Uint8Array(6).fill(255) } },
    };
    expect(frameMax(empty, 'rain', 0)).toBeNull();
  });

  it('returns no frames when canvas is not available', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(renderFrames(h, 'risk', rules)).toEqual([]);
  });

  it('renders one canvas per hour when canvas is available', () => {
    const putImageData = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      putImageData,
    } as unknown as CanvasRenderingContext2D);
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    );
    const frames = renderFrames(h, 'risk', rules);
    expect(frames).toHaveLength(49);
    // smoothed: several pixels per cell (lib/heatSmooth)
    expect(frames[0]!.width).toBe(h.cols * upscaleFactor(h.rows, h.cols));
    expect(frames[0]!.height).toBe(h.rows * upscaleFactor(h.rows, h.cols));
    expect(putImageData).toHaveBeenCalledTimes(49);
  });
});
