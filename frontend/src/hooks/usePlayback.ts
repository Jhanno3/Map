import { useEffect } from 'react';

import { livePoint, type TimelineRange } from '@/lib/timeline';
import { useTimelineStore } from '@/state/timelineStore';

/** Plays the timeline: the whole trip in `durationS` seconds, driven by requestAnimationFrame. */
export function usePlayback(range: TimelineRange | null, durationS = 20) {
  useEffect(() => {
    if (!range) return undefined;
    let frame = 0;
    let last = 0;
    const speed = (range.endMs - range.startMs) / (durationS * 1000);

    const step = (ts: number) => {
      const state = useTimelineStore.getState();
      if (!state.playing) return;
      const dt = last ? ts - last : 0;
      last = ts;
      const current = state.selectedMs ?? livePoint(range, state.nowMs);
      const next =
        current >= range.endMs ? range.startMs : Math.min(range.endMs, current + dt * speed);
      state.select(next);
      frame = requestAnimationFrame(step);
    };

    const unsubscribe = useTimelineStore.subscribe((s, prev) => {
      if (s.playing && !prev.playing) {
        last = 0;
        frame = requestAnimationFrame(step);
      }
    });
    if (useTimelineStore.getState().playing) frame = requestAnimationFrame(step);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [range, durationS]);
}
