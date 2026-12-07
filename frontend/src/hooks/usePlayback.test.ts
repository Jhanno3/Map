import { renderHook } from '@testing-library/react';

import { usePlayback } from '@/hooks/usePlayback';
import { useTimelineStore } from '@/state/timelineStore';

const H = 3_600_000;
const range = { startMs: 0, endMs: 10 * H };

describe('usePlayback', () => {
  let callbacks: FrameRequestCallback[] = [];
  const runFrame = (ts: number) => {
    const pending = callbacks;
    callbacks = [];
    pending.forEach((cb) => cb(ts));
  };

  beforeEach(() => {
    callbacks = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => callbacks.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    useTimelineStore.setState({ nowMs: 2 * H, selectedMs: null, playing: false });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('advances the timeline while playing and stops when paused', () => {
    renderHook(() => usePlayback(range, 10));
    useTimelineStore.getState().setPlaying(true);
    runFrame(1000);
    runFrame(2000); // 1 s of a 10 s playback = 1 trip hour
    expect(useTimelineStore.getState().selectedMs).toBe(3 * H);

    useTimelineStore.getState().setPlaying(false);
    runFrame(3000);
    expect(useTimelineStore.getState().selectedMs).toBe(3 * H);
  });

  it('wraps to the start after reaching arrival', () => {
    useTimelineStore.setState({ selectedMs: 10 * H, playing: true });
    renderHook(() => usePlayback(range, 10));
    runFrame(1000);
    expect(useTimelineStore.getState().selectedMs).toBe(0);
  });

  it('does nothing without a trip', () => {
    renderHook(() => usePlayback(null));
    useTimelineStore.getState().setPlaying(true);
    expect(callbacks).toHaveLength(0);
  });
});
