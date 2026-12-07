import {
  decodeBase64,
  decodeHeatmap,
  frameIndexAt,
  frameRgba,
  maskedCells,
  renderFrames,
} from '@/lib/heatmap';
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
    const h = decodeHeatmap(heatmapDto);
    expect(h.hours).toBe(49);
    expect(h.layers.risk.bytes.length).toBe(49 * h.cells.length);
    expect(h.bounds[0]).toBeLessThan(h.bounds[2]);
  });

  it('finds the frame for a time and returns null outside the forecast', () => {
    const h = decodeHeatmap(heatmapDto);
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
  const h = decodeHeatmap(heatmapDto);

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
    expect(frames[0]!.width).toBe(h.cols);
    expect(putImageData).toHaveBeenCalledTimes(49);
  });
});
