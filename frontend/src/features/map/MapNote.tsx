import { formatClock } from '@/lib/format';
import { type DecodedHeatmap, frameIndexAt, frameMax, heatmapFor, peakHour } from '@/lib/heatmap';
import { UNITS } from '@/lib/heatScale';
import { livePoint, type TimelineRange } from '@/lib/timeline';
import { useMapUiStore } from '@/state/mapUiStore';
import { useTimelineStore } from '@/state/timelineStore';

interface MapNoteProps {
  range: TimelineRange;
  /** every update's heatmap, oldest first */
  heatmaps: DecodedHeatmap[];
  showHeatmap: boolean;
  /** bottom-left instead of top-left, when the trip controls float over the map */
  atBottom?: boolean;
}

/**
 * Top-left note (the bottom row belongs to the map attribution). Subscribes to the timeline itself
 * so the map never re-renders per tick. In the Rain and Snow views it says when none is forecast at
 * the shown hour, and when the most is expected, so an empty map is never a mystery.
 */
export function MapNote({ range, heatmaps, showHeatmap, atBottom = false }: MapNoteProps) {
  const timeMs = useTimelineStore((s) => s.selectedMs ?? livePoint(range, s.nowMs));
  const variable = useMapUiStore((s) => s.heatVariable);
  const heatmap = heatmapFor(heatmaps, timeMs);
  const frame = heatmap ? frameIndexAt(heatmap, timeMs) : null;
  const noForecast = heatmap !== null && frame === null;
  const precipitation = variable === 'rain' || variable === 'snow' ? variable : null;
  // ~49 frames x ~200 cells: cheap enough to recompute on every timeline step
  const peak = heatmap && precipitation ? peakHour(heatmap, precipitation) : null;
  const dryNow =
    showHeatmap &&
    precipitation !== null &&
    heatmap !== null &&
    frame !== null &&
    (frameMax(heatmap, precipitation, frame) ?? 0) <= 0;

  return (
    <div
      className={`pointer-events-none absolute left-3 ${atBottom ? 'bottom-3' : 'top-3'} max-w-[calc(100%-1.5rem)] lg:max-w-[calc(100%-17rem)] rounded-lg bg-bg/85 px-2.5 py-2 text-xs text-soft`}
    >
      {showHeatmap && noForecast ? (
        <span className="text-[#E3B505]">No forecast for this time yet</span>
      ) : (
        <>
          Dots: weather at truck ETA
          {showHeatmap && <> · Heatmap: forecast at {formatClock(new Date(timeMs))}</>}
        </>
      )}
      {dryNow && (
        <div className="mt-1 text-text">
          No {precipitation} in this region at this hour ·{' '}
          {peak ? (
            <>
              most {precipitation}: {formatClock(new Date(peak.timeMs))} ({peak.value.toFixed(2)}{' '}
              {UNITS[precipitation]})
            </>
          ) : (
            <>none forecast in the next 48 h</>
          )}
        </div>
      )}
    </div>
  );
}
