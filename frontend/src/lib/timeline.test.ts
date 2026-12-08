import { clamp, livePoint } from '@/lib/timeline';

const H = 3_600_000;
const range = { startMs: 0, endMs: 10 * H };

describe('timeline', () => {
  it('clamps a value into a range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it('holds the live point at departure before the trip starts (FR-025a)', () => {
    expect(livePoint(range, -2 * H)).toBe(0);
    expect(livePoint(range, 3 * H)).toBe(3 * H);
  });
});
