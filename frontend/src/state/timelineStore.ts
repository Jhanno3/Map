/**
 * Timeline UI state (spec US3). Read by the map through `subscribe`, so dragging the timeline
 * updates deck.gl layers without re-rendering the React tree (Constitution IV).
 */
import { create } from 'zustand';

interface TimelineState {
  /** current wall-clock time, ticked every second */
  nowMs: number;
  /** null = following live; otherwise the time the driver dragged to */
  selectedMs: number | null;
  playing: boolean;
  setNow: (ms: number) => void;
  select: (ms: number) => void;
  backToLive: () => void;
  setPlaying: (playing: boolean) => void;
}

export const useTimelineStore = create<TimelineState>()((set) => ({
  nowMs: Date.now(),
  selectedMs: null,
  playing: false,
  setNow: (nowMs) => set({ nowMs }),
  select: (selectedMs) => set({ selectedMs }),
  backToLive: () => set({ selectedMs: null, playing: false }),
  setPlaying: (playing) => set({ playing }),
}));
