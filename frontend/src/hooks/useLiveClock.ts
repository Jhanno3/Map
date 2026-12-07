import { useEffect } from 'react';

import { useTimelineStore } from '@/state/timelineStore';

/** Moves the timeline's live point forward every second. */
export function useLiveClock(intervalMs = 1000) {
  useEffect(() => {
    const id = window.setInterval(() => useTimelineStore.getState().setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
}
