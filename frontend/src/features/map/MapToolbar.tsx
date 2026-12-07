import type { HeatVariable, RiskRulesDTO } from '@/api/types';
import { Segmented } from '@/components/Segmented';
import { useMapUiStore } from '@/state/mapUiStore';

const INTERVALS = [10, 25, 50].map((v) => ({ value: v, label: `${v} mi` }));
const VARIABLES: { value: HeatVariable; label: string }[] = [
  { value: 'risk', label: 'Risk' },
  { value: 'wind', label: 'Wind' },
  { value: 'rain', label: 'Rain' },
  { value: 'snow', label: 'Snow' },
];

export function MapToolbar({
  rules,
  intervalMiles,
}: {
  rules: RiskRulesDTO;
  intervalMiles: number | null;
}) {
  const showHeatmap = useMapUiStore((s) => s.showHeatmap);
  const heatVariable = useMapUiStore((s) => s.heatVariable);
  const { toggleHeatmap, setHeatVariable } = useMapUiStore.getState();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {intervalMiles !== null && (
        <Segmented
          label="Sample every"
          options={INTERVALS}
          value={intervalMiles}
          readOnly
          hint="Chosen automatically from the trip length (FR-006)"
        />
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs text-soft">
        {rules.levels.map((l) => (
          <span key={l.level} className="inline-flex items-center gap-1.5">
            <i
              className="size-2.5 rounded-[3px]"
              style={{ background: l.color }}
              aria-hidden="true"
            />
            {l.name}
          </span>
        ))}
        <button
          type="button"
          aria-pressed={showHeatmap}
          onClick={toggleHeatmap}
          className={`h-9 cursor-pointer rounded-lg border border-line-2 px-3 text-[13px] text-text ${
            showHeatmap ? 'bg-active' : ''
          }`}
        >
          Heatmap {showHeatmap ? 'on' : 'off'}
        </button>
        {showHeatmap && (
          <Segmented
            label="Show"
            options={VARIABLES}
            value={heatVariable}
            onChange={setHeatVariable}
          />
        )}
      </div>
    </div>
  );
}
