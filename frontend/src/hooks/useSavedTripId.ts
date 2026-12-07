import { useCallback, useState } from 'react';

/** Where the current trip id is kept, so reopening the page brings the trip back (FR-035). */
export const SAVED_TRIP_KEY = 'truck-routing.trip-id';

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(SAVED_TRIP_KEY);
  } catch {
    return null; // storage can be unavailable (private mode, blocked cookies)
  }
}

export function useSavedTripId(): [string | null, (tripId: string | null) => void] {
  const [tripId, setTripId] = useState<string | null>(readSaved);
  const save = useCallback((next: string | null) => {
    try {
      if (next) window.localStorage.setItem(SAVED_TRIP_KEY, next);
      else window.localStorage.removeItem(SAVED_TRIP_KEY);
    } catch {
      // Not saved: the trip still works for this visit.
    }
    setTripId(next);
  }, []);
  return [tripId, save];
}
