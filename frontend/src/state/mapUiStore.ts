import { create } from 'zustand';

import type { HeatVariable } from '@/api/types';

interface MapUiState {
  /** route the driver is looking at; null = the recommended one */
  viewedRouteId: string | null;
  selectedCheckpoint: number | null;
  showHeatmap: boolean;
  heatVariable: HeatVariable;
  viewRoute: (id: string) => void;
  selectCheckpoint: (index: number | null) => void;
  toggleHeatmap: () => void;
  setHeatVariable: (v: HeatVariable) => void;
  reset: () => void;
}

export const useMapUiStore = create<MapUiState>()((set) => ({
  viewedRouteId: null,
  selectedCheckpoint: null,
  showHeatmap: true,
  heatVariable: 'risk',
  viewRoute: (viewedRouteId) => set({ viewedRouteId, selectedCheckpoint: null }),
  selectCheckpoint: (selectedCheckpoint) => set({ selectedCheckpoint }),
  toggleHeatmap: () => set((s) => ({ showHeatmap: !s.showHeatmap })),
  setHeatVariable: (heatVariable) => set({ heatVariable }),
  reset: () => set({ viewedRouteId: null, selectedCheckpoint: null }),
}));
