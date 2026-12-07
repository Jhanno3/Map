import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';

import { geocode } from '@/api/geocode';
import type { LocationDTO } from '@/api/types';

interface LocationInputProps {
  label: string;
  value: LocationDTO | null;
  onChange: (value: LocationDTO | null) => void;
  error?: string | undefined;
}

const shortLabel = (l: LocationDTO) => l.label.split(',').slice(0, 2).join(',');

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/** Text field with address suggestions (FR-001). A value only counts once picked from the list. */
export function LocationInput({ label, value, onChange, error }: LocationInputProps) {
  const id = useId();
  const [text, setText] = useState(value ? shortLabel(value) : '');
  const [open, setOpen] = useState(false);
  const query = useDebounced(text.trim(), 250);
  const { data: results = [] } = useQuery({
    queryKey: ['geocode', query],
    queryFn: () => geocode(query),
    enabled: open && query.length >= 2,
    staleTime: 60_000,
  });

  const pick = (loc: LocationDTO) => {
    onChange(loc);
    setText(shortLabel(loc));
    setOpen(false);
  };

  return (
    <label
      className="relative flex w-full flex-col gap-1.5 text-xs text-soft sm:w-auto"
      htmlFor={id}
    >
      {label}
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={`${id}-list`}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        className="h-10 w-full rounded-lg sm:w-44 border border-line-2 bg-input px-3 text-sm text-text aria-invalid:border-[#D93A3A]"
      />
      {open && results.length > 0 && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute top-full z-20 mt-1 w-64 overflow-hidden rounded-lg border border-line-2 bg-input shadow-lg"
        >
          {results.map((r) => (
            <li key={r.label} role="option" aria-selected={value?.label === r.label}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(r)}
                className="w-full px-3 py-2 text-left text-sm text-text hover:bg-raised"
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <span className="max-w-44 text-[11px] text-[#F08A8A]">{error}</span>}
    </label>
  );
}
