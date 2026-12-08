/** Status and event wording for the trip controls (FR-026, FR-030, FR-033). Pure. */
import type { TripEvent, TripStatus } from '@/api/types';
import type { PauseView, TripView } from '@/mappers/tripMapper';

export type PrimaryAction = 'start' | 'pause' | 'resume' | 'check-again' | null;

const openPause = (pauses: PauseView[]) => {
  const last = pauses.at(-1);
  return last && last.endMs === null ? last : null;
};

export function statusLabel(trip: Pick<TripView, 'status' | 'pauses'>): string {
  const labels: Record<TripStatus, string> = {
    planned: 'Planned',
    driving: 'Driving',
    paused: 'Paused',
    blocked: 'Blocked',
    completed: 'Completed',
  };
  const pause = trip.status === 'paused' ? openPause(trip.pauses) : null;
  if (pause) return pause.trigger === 'auto' ? 'Paused · auto' : 'Paused · manual';
  return labels[trip.status];
}

/** The one button the driver needs now. */
export function primaryAction(status: TripStatus): PrimaryAction {
  const actions: Record<TripStatus, PrimaryAction> = {
    planned: 'start',
    driving: 'pause',
    paused: 'resume',
    blocked: 'check-again',
    completed: null,
  };
  return actions[status];
}

/** What to tell the driver after a command made something happen. */
export function eventMessage(event: TripEvent): string {
  const messages: Record<TripEvent, string> = {
    auto_paused: 'Auto-paused: the truck stayed within 1 mile for over an hour.',
    auto_resumed:
      'Auto-resumed: the truck moved more than 1 mile. The rest of the trip was re-checked.',
    completed: 'Arrived: the truck is within 1 mile of the destination.',
    blocked: 'No Travel ahead and no safe alternative.',
    alternatives_offered: 'High risk ahead: 3 new routes from here are ready to compare.',
  };
  return messages[event];
}

/** Text for the auto-pause hint while the trip is paused. */
export function pauseHint(trip: Pick<TripView, 'status' | 'pauses'>): string | null {
  const pause = trip.status === 'paused' ? openPause(trip.pauses) : null;
  if (!pause) return null;
  return pause.trigger === 'auto'
    ? 'Moving more than 1 mile resumes the trip on its own, or press Resume.'
    : 'Press Resume when you are back on the road.';
}
