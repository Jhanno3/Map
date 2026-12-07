import { formatClock } from '@/lib/format';
import { type DecodedHeatmap, frameIndexAt } from '@/lib/heatmap';
import { livePoint, type TimelineRange } from '@/lib/timeline';
import { useTimelineStore } from '@/state/timelineStore';

interface MapNoteProps {
  range: TimelineRange;
  heatmap: DecodedHeatmap | null;
  showHeatmap: boolean;
}

/** Top-left note (the bottom row belongs to the map attribution). Subscribes to the timeline itself so the map never re-renders per tick. */
export function MapNote({ range, heatmap, showHeatmap }: MapNoteProps) {
  const timeMs = useTimelineStore((s) => s.selectedMs ?? livePoint(range, s.nowMs));
  const noForecast = heatmap !== null && frameIndexAt(heatmap, timeMs) === null;
  return (
    <div className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-1.5rem)] rounded-lg bg-bg/85 px-2.5 py-2 text-xs text-soft">
      {showHeatmap && noForecast ? (
        <span className="text-[#E3B505]">No forecast for this time yet</span>
      ) : (
        <>
          Dots: weather at truck ETA
          {showHeatmap && <> · Heatmap: forecast at {formatClock(new Date(timeMs))}</>}
        </>
      )}
    </div>
  );
}
