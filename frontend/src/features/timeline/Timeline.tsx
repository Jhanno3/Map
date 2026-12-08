import { PauseIcon, PlayIcon } from '@/components/icons';
import { Panel } from '@/components/Panel';
import { formatClock, formatMiles, formatOffset } from '@/lib/format';
import {
  clamp,
  fractionOf,
  livePoint,
  tickHours,
  type TimelineRange,
  timelineParts,
} from '@/lib/timeline';
import { useTimelineStore } from '@/state/timelineStore';

interface TimelineProps {
  range: TimelineRange;
  forecastLimitMs: number;
  forecastLimitMile: number;
  /** pauses of the trip; an open one runs up to now (FR-036) */
  pauses?: { startMs: number; endMs: number | null; trigger: 'manual' | 'auto' }[];
}

const pct = (f: number) => `${(f * 100).toFixed(3)}%`;
const HOUR_MS = 3_600_000;

/**
 * Whole-trip timeline (spec US3): grey = time gone, blue = future with forecast,
 * hatched = no forecast yet. Dragging away from live shows the shadow truck on the map.
 */
export function Timeline({
  range,
  forecastLimitMs,
  forecastLimitMile,
  pauses = [],
}: TimelineProps) {
  const nowMs = useTimelineStore((s) => s.nowMs);
  const selectedMs = useTimelineStore((s) => s.selectedMs);
  const playing = useTimelineStore((s) => s.playing);
  const { select, backToLive, setPlaying } = useTimelineStore.getState();

  const live = livePoint(range, nowMs);
  const current = selectedMs ?? live;
  const parts = timelineParts(range, nowMs, forecastLimitMs);
  const thumb = fractionOf(range, current);
  const isLive = selectedMs === null;
  const label = `${formatOffset(range.startMs, current)} · ${formatClock(new Date(current))}`;

  return (
    <Panel className="flex items-center gap-3.5 px-3.5 py-3">
      <button
        type="button"
        aria-label={playing ? 'Pause timeline' : 'Play timeline'}
        onClick={() => setPlaying(!playing)}
        className="flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] bg-accent text-bg"
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>

      <div className="flex flex-1 flex-col gap-1.5 text-xs text-soft">
        <div className="flex items-center justify-between gap-2">
          <span>
            Trip time <b className="font-mono font-medium text-text">{label}</b>
          </span>
          {isLive ? (
            <span className="flex items-center gap-1.5 text-[11px] text-accent">
              <i className="size-1.5 rounded-full bg-accent" aria-hidden="true" /> LIVE
            </span>
          ) : (
            <button
              type="button"
              onClick={backToLive}
              className="h-7 cursor-pointer rounded-md border border-line-2 px-2.5 text-xs text-text hover:bg-active"
            >
              Back to live
            </button>
          )}
        </div>

        {/* The range input is invisible; show its keyboard focus on the track instead. */}
        <div className="relative h-6 rounded-md outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-accent">
          <div className="absolute inset-x-0 top-2 h-2 overflow-hidden rounded bg-bg">
            <span
              data-part="past"
              className="absolute inset-y-0 left-0 bg-[#4A5562]"
              style={{ width: pct(parts.live) }}
            />
            <span
              data-part="forecast"
              className="absolute inset-y-0 bg-accent/80"
              style={{ left: pct(parts.live), width: pct(parts.forecast - parts.live) }}
            />
            <span
              data-part="no-forecast"
              className="hatched absolute inset-y-0"
              style={{ left: pct(parts.forecast), right: 0 }}
            />
            {pauses.map((p) => {
              const from = fractionOf(range, p.startMs);
              const to = fractionOf(range, p.endMs ?? nowMs);
              return (
                <span
                  key={p.startMs}
                  data-part="pause"
                  title={`${p.trigger === 'auto' ? 'Auto' : 'Manual'} pause from ${formatClock(new Date(p.startMs))}`}
                  className="absolute inset-y-0 bg-[#F3C969]/80"
                  style={{ left: pct(from), width: pct(Math.max(to - from, 0.004)) }}
                />
              );
            })}
          </div>
          <span
            aria-hidden="true"
            className="absolute top-0.5 h-5 w-0.5 -translate-x-1/2 rounded bg-text"
            style={{ left: pct(parts.live) }}
          />
          <span
            aria-hidden="true"
            className={`absolute top-1 size-4 -translate-x-1/2 rounded-full border-2 border-bg ${
              isLive ? 'bg-text' : 'bg-[#F3C969]'
            }`}
            style={{ left: pct(thumb) }}
          />
          <input
            type="range"
            aria-label="Trip timeline"
            aria-valuetext={label}
            min={range.startMs}
            max={range.endMs}
            step={300_000}
            value={current}
            onChange={(e) => {
              setPlaying(false);
              select(Number(e.target.value));
            }}
            onKeyDown={(e) => {
              const step = {
                ArrowRight: HOUR_MS,
                ArrowUp: HOUR_MS,
                ArrowLeft: -HOUR_MS,
                ArrowDown: -HOUR_MS,
              }[e.key];
              if (step === undefined) return;
              e.preventDefault();
              setPlaying(false);
              select(clamp(current + step, range.startMs, range.endMs));
            }}
            className="absolute inset-0 w-full cursor-pointer opacity-0 focus-visible:outline-none"
          />
        </div>

        <div className="relative h-4 font-mono text-[11px] text-tick" aria-hidden="true">
          {tickHours(range)
            .map((h) => ({ h, f: fractionOf(range, range.startMs + h * HOUR_MS) }))
            .filter(({ f }) => f <= 0.94) // keep the last label inside the bar
            .map(({ h, f }) => (
              <span
                key={h}
                className="absolute -translate-x-1/2 first:translate-x-0"
                style={{ left: pct(f) }}
              >
                {h}h
              </span>
            ))}
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 text-[11px] text-muted">
          <span>
            Arrive{' '}
            <b className="font-mono font-medium text-soft">{formatClock(new Date(range.endMs))}</b>
          </span>
          {parts.forecast < 1 && (
            <span>
              Forecast to mile {formatMiles(forecastLimitMile)} · after that: no forecast yet
            </span>
          )}
        </div>
      </div>
    </Panel>
  );
}
