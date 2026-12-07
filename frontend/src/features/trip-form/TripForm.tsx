import { useState } from 'react';

import { USE_MOCK_API } from '@/api/client';
import type { LocationDTO, PlanTripRequest } from '@/api/types';
import { formatPounds, toDateTimeLocal } from '@/lib/format';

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

interface TripFormProps {
  onSubmit: (request: PlanTripRequest) => void;
  submitting: boolean;
}

export function TripForm({ onSubmit, submitting }: TripFormProps) {
  const [values, setValues] = useState<TripFormValues>(() => ({
    origin: DALLAS,
    destination: DENVER,
    departure: defaultDeparture(),
    loadLb: 42_000,
  }));
  const [errors, setErrors] = useState<TripFormErrors>({});
  const set = <K extends keyof TripFormValues>(key: K, value: TripFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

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
      clock_mode: 'live',
    });
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label="Plan a trip"
      className="flex flex-[1_1_640px] flex-wrap items-start gap-3 sm:justify-end"
    >
      <LocationInput
        label="Origin"
        value={values.origin}
        onChange={(v) => set('origin', v)}
        error={errors.origin}
      />
      <LocationInput
        label="Destination"
        value={values.destination}
        onChange={(v) => set('destination', v)}
        error={errors.destination}
      />
      <label className="flex w-full flex-col gap-1.5 text-xs text-soft sm:w-auto">
        Departure
        <input
          type="datetime-local"
          value={values.departure}
          aria-invalid={Boolean(errors.departure)}
          onChange={(e) => set('departure', e.target.value)}
          className="h-10 w-full rounded-lg sm:w-52 border border-line-2 bg-input px-3 text-sm text-text [color-scheme:dark] aria-invalid:border-[#D93A3A]"
        />
        {errors.departure && <span className="text-[11px] text-[#F08A8A]">{errors.departure}</span>}
      </label>
      <label className="flex w-full flex-col gap-1.5 text-xs text-soft sm:w-56">
        <span className="flex justify-between">
          Load weight{' '}
          <b className="font-mono font-medium text-text">{formatPounds(values.loadLb)}</b>
        </span>
        <input
          type="range"
          min={1000}
          max={MAX_LOAD_LB}
          step={500}
          value={values.loadLb}
          aria-label="Load weight in pounds"
          aria-invalid={Boolean(errors.loadLb)}
          onChange={(e) => set('loadLb', Number(e.target.value))}
          className="h-10"
        />
        {errors.loadLb && <span className="text-[11px] text-[#F08A8A]">{errors.loadLb}</span>}
      </label>
      <div className="flex items-end gap-3 self-end">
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
          className="h-10 cursor-pointer rounded-lg bg-accent px-4 text-sm font-semibold text-bg disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? 'Planning…' : 'Plan route'}
        </button>
      </div>
    </form>
  );
}
