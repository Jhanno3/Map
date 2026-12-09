export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string | number> {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: SegmentedProps<T>) {
  return (
    <div
      className="flex gap-1 rounded-[10px] border border-line-2 bg-input p-1"
      role="group"
      aria-label={label}
    >
      <span className="self-center px-2 text-xs text-muted">{label}</span>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`h-9 min-w-14 cursor-pointer rounded-[7px] px-2 text-[13px] ${
              on ? 'bg-accent text-bg' : 'text-[#C9D2DC]'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
