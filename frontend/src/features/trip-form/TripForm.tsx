import { useEffect, useId, useState } from 'react';

import { USE_MOCK_API } from '@/api/client';
import type { ClockMode, LocationDTO, PlanTripRequest } from '@/api/types';
import { toDateTimeLocal } from '@/lib/format';
import type { TripView } from '@/mappers/tripMapper';

import { LocationInput } from './LocationInput';
import {
  MAX_LOAD_LB,
  type TripFormErrors,
  type TripFormValues,
  validateTripForm,
} from './validation';

const DALLAS: LocationDTO = { label: 'Dallas, Texas, United States', lat: 32.7767, lon: -96.797 };
const DENVER: LocationDTO = {
  label: 'Denver, Colorado, United States',
  lat: 39.7392,
  lon: -104.9903,
};

/** Next quarter hour, one hour from now. */
function defaultDeparture(): string {
  const d = new Date(Date.now() + 3_600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return toDateTimeLocal(d);
}

interface FormState extends TripFormValues {
  clockMode: ClockMode;
}

/** The saved trip's own values, so the form and the routes below it always agree. */
function fromTrip(trip: TripView | null): FormState {
  if (!trip) {
    return {
      origin: DALLAS,
      destination: DENVER,
      departure: defaultDeparture(),
      loadLb: 42_000,
      clockMode: 'live',
    };
  }
  return {
    origin: trip.places.origin,
    destination: trip.places.destination,
    departure: toDateTimeLocal(new Date(trip.departureMs)),
    loadLb: trip.loadLb,
    clockMode: trip.clockMode,
  };
}

const sameForm = (a: FormState, b: FormState) =>
  a.origin?.label === b.origin?.label &&
  a.destination?.label === b.destination?.label &&
  a.departure === b.departure &&
  a.loadLb === b.loadLb &&
  a.clockMode === b.clockMode;

interface TripFormProps {
  onSubmit: (request: PlanTripRequest) => void;
  submitting: boolean;
  /** the trip on screen: the form starts from its values (remount it with `key` per trip) */
  trip?: TripView | null;
  /** tells the page when the form no longer matches that trip */
  onEdited?: (edited: boolean) => void;
}

export function TripForm({ onSubmit, submitting, trip = null, onEdited }: TripFormProps) {
  const [initial] = useState(() => fromTrip(trip));
  const [values, setValues] = useState<FormState>(initial);
  const [errors, setErrors] = useState<TripFormErrors>({});
  // Live = device GPS and the real clock; simulated = drive the truck by hand (FR-034).
  const clockMode = values.clockMode;
  const setClockMode = (mode: ClockMode) => setValues((v) => ({ ...v, clockMode: mode }));
  const ids = useId();
  const errorId = (key: keyof TripFormValues) => `${ids}-${key}-error`;
  // Fixing a field clears its message right away; the rest wait for the next submit.
  const set = <K extends keyof TripFormValues>(key: K, value: TripFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors(({ [key]: _fixed, ...rest }) => rest);
  };

  const edited = trip !== null && !sameForm(values, initial);
  useEffect(() => onEdited?.(edited), [edited, onEdited]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateTripForm(values, Date.now());
    setErrors(found);
    if (Object.keys(found).length > 0 || !values.origin || !values.destination) return;
    onSubmit({
      origin: values.origin,
      destination: values.destination,
      departure_at: new Date(values.departure).toISOString(),
      load_lb: values.loadLb,
      clock_mode: clockMode,
    });
  };

  return (
    <form noValidate onSubmit={submit} aria-label="Plan a trip" className="flex flex-col gap-3">
      <LocationInput
        label="Origin"
        value={values.origin}
        onChange={(v) => set('origin', v)}
        error={errors.origin}
        errorId={errorId('origin')}
      />
      <LocationInput
        label="Destination"
        value={values.destination}
        onChange={(v) => set('destination', v)}
        error={errors.destination}
        errorId={errorId('destination')}
      />
      <label className="flex w-full flex-col gap-1.5 text-xs text-soft">
        Departure
        <input
          type="datetime-local"
          value={values.departure}
          aria-invalid={Boolean(errors.departure)}
          aria-describedby={errors.departure ? errorId('departure') : undefined}
          onChange={(e) => set('departure', e.target.value)}
          className="h-10 w-full rounded-lg border border-line-2 bg-input px-3 text-sm text-text [color-scheme:dark] aria-invalid:border-[#D93A3A]"
        />
        {errors.departure && (
          <span id={errorId('departure')} className="text-xs text-[#F08A8A]">
            {errors.departure}
          </span>
        )}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex min-w-0 flex-col gap-1.5 text-xs text-soft">
          Load weight
          <span className="relative">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LOAD_LB}
              step={100}
              value={Number.isNaN(values.loadLb) ? '' : values.loadLb}
              aria-label="Load weight in pounds"
              aria-invalid={Boolean(errors.loadLb)}
              aria-describedby={errors.loadLb ? errorId('loadLb') : undefined}
              onChange={(e) => set('loadLb', e.target.valueAsNumber)}
              className="h-10 w-full rounded-lg border border-line-2 bg-input pr-9 pl-3 font-mono text-sm text-text [appearance:textfield] aria-invalid:border-[#D93A3A] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span
              className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted"
              aria-hidden="true"
            >
              lb
            </span>
          </span>
          {errors.loadLb && (
            <span id={errorId('loadLb')} className="text-xs text-[#F08A8A]">
              {errors.loadLb}
            </span>
          )}
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-xs text-soft">
          Position
          <select
            value={clockMode}
            aria-label="Truck position source"
            onChange={(e) => setClockMode(e.target.value as ClockMode)}
            className="h-10 w-full cursor-pointer rounded-lg border border-line-2 bg-input px-2.5 text-sm text-text [color-scheme:dark]"
          >
            <option value="live">GPS · live</option>
            <option value="simulated">Simulated</option>
          </select>
        </label>
      </div>
      <div className="flex items-stretch gap-3">
        {USE_MOCK_API && (
          <span
            className="flex h-10 items-center rounded-lg border border-dashed border-line-3 px-3 text-xs text-muted"
            title="The backend is not connected yet: results are a fixed Dallas → Denver sample at 42,000 lb."
          >
            Sample data
          </span>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="h-10 flex-1 cursor-pointer rounded-lg bg-accent px-4 text-sm font-semibold text-bg disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? 'Planning…' : 'Plan route'}
        </button>
      </div>
    </form>
  );
}
