import { useState } from 'react';

import type { TripStatus } from '@/api/types';

/** Driving, paused or blocked: the trip is under way and the map gets the screen. */
export function onTheRoad(status: TripStatus): boolean {
  return status === 'driving' || status === 'paused' || status === 'blocked';
}

/**
 * Whether the planner side panel is open. It is open while planning and folds away once the trip
 * is on the road; the driver can open or close it at any time. The choice holds until the trip
 * changes, or starts or ends: then the default for the new state applies again.
 */
export function usePlannerPanel(tripId: string | null, driving: boolean) {
  const key = `${tripId ?? ''}:${driving}`;
  const [choice, setChoice] = useState<{ key: string; open: boolean } | null>(null);
  const open = choice?.key === key ? choice.open : !driving;
  return { open, toggle: () => setChoice({ key, open: !open }) };
}
