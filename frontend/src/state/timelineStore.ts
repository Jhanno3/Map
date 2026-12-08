/**
 * Map time state (spec US3): the live clock, and an optional moment to show instead of it. Read
 * by the map through `subscribe`, so a tick updates deck.gl layers without re-rendering the React
 * tree (Constitution IV).
 */
import { create } from 'zustand';

interface TimelineState {
  /** current wall-clock time, ticked every second */
  nowMs: number;
  /** null = following live; otherwise a moment chosen to show instead */
  selectedMs: number | null;
  setNow: (ms: number) => void;
  select: (ms: number) => void;
  backToLive: () => void;
}

export const useTimelineStore = create<TimelineState>()((set) => ({
  nowMs: Date.now(),
  selectedMs: null,
  setNow: (nowMs) => set({ nowMs }),
  select: (selectedMs) => set({ selectedMs }),
  backToLive: () => set({ selectedMs: null }),
}));
