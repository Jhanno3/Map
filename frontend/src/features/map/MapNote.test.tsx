import { render, screen } from '@testing-library/react';

import { MapNote } from '@/features/map/MapNote';
import { decodeHeatmap } from '@/lib/heatmap';
import { useTimelineStore } from '@/state/timelineStore';
import { heatmapDto } from '@/test/fixtures';

const heatmap = decodeHeatmap(heatmapDto);
const range = { startMs: heatmap.framesStartMs, endMs: heatmap.framesStartMs + 60 * 3_600_000 };

describe('MapNote', () => {
  it('names the heatmap hour while there is a forecast', () => {
    useTimelineStore.setState({ nowMs: range.startMs, selectedMs: null });
    render(<MapNote range={range} heatmap={heatmap} showHeatmap />);
    expect(screen.getByText(/Heatmap: forecast at/)).toBeInTheDocument();
  });

  it('says there is no forecast past the limit (FR-025i)', () => {
    useTimelineStore.setState({ selectedMs: range.startMs + 55 * 3_600_000 });
    render(<MapNote range={range} heatmap={heatmap} showHeatmap />);
    expect(screen.getByText('No forecast for this time yet')).toBeInTheDocument();
  });

  it('only mentions checkpoints when the heatmap is off', () => {
    render(<MapNote range={range} heatmap={heatmap} showHeatmap={false} />);
    expect(screen.getByText('Dots: weather at truck ETA')).toBeInTheDocument();
  });
});
