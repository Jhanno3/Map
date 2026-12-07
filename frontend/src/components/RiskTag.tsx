export function RiskTag({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-sans">
      <i className="size-2 rounded-full" style={{ background: color }} aria-hidden="true" />
      {name}
    </span>
  );
}
