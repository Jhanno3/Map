import type { LocationDTO } from '@/api/types';

export const MAX_LOAD_LB = 80_000;

export interface TripFormValues {
  origin: LocationDTO | null;
  destination: LocationDTO | null;
  /** value of <input type="datetime-local"> (local time) */
  departure: string;
  loadLb: number;
}

export type TripFormErrors = Partial<Record<keyof TripFormValues, string>>;

/** FR-001..FR-004 */
export function validateTripForm(values: TripFormValues, nowMs: number): TripFormErrors {
  const errors: TripFormErrors = {};
  if (!values.origin) errors.origin = 'Choose an origin from the suggestions.';
  if (!values.destination) errors.destination = 'Choose a destination from the suggestions.';
  if (
    values.origin &&
    values.destination &&
    values.origin.lat === values.destination.lat &&
    values.origin.lon === values.destination.lon
  ) {
    errors.destination = 'Destination must be different from the origin.';
  }
  const departureMs = Date.parse(values.departure);
  if (Number.isNaN(departureMs)) errors.departure = 'Enter a departure date and time.';
  else if (departureMs < nowMs - 60_000) errors.departure = 'Departure cannot be in the past.';
  if (!Number.isInteger(values.loadLb) || values.loadLb < 1 || values.loadLb > MAX_LOAD_LB) {
    errors.loadLb = `Load must be a whole number from 1 to ${MAX_LOAD_LB.toLocaleString('en-US')} lb.`;
  }
  return errors;
}
