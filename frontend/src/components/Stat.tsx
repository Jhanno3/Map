export function Stat({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string | undefined;
}) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-[11px] text-muted">{label}</span>
      <b className="font-mono font-medium" style={color ? { color } : undefined}>
        {value}
      </b>
    </span>
  );
}
