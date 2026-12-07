export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string | number> {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange?: (value: T) => void;
  /** read-only: shows the value but cannot be changed (for example the automatic interval) */
  readOnly?: boolean;
  hint?: string;
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  readOnly = false,
  hint,
}: SegmentedProps<T>) {
  return (
    <div
      className="flex gap-1 rounded-[10px] border border-line-2 bg-input p-1"
      role="group"
      aria-label={label}
      title={hint}
    >
      <span className="self-center px-2 text-xs text-muted">{label}</span>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={readOnly && !on}
            onClick={readOnly ? undefined : () => onChange?.(o.value)}
            className={`h-9 min-w-14 rounded-[7px] px-2 text-[13px] ${
              on ? 'bg-accent text-bg' : 'text-[#C9D2DC] disabled:opacity-40'
            } ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
