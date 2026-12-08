import { render, screen } from '@testing-library/react';

import { MapNote } from '@/features/map/MapNote';
import { decodeHeatmap, type DecodedHeatmap } from '@/lib/heatmap';
import { useMapUiStore } from '@/state/mapUiStore';
import { useTimelineStore } from '@/state/timelineStore';
import { heatmapDto } from '@/test/fixtures';

const heatmap = decodeHeatmap(heatmapDto, Date.parse(heatmapDto.frames_start));
const range = { startMs: heatmap.framesStartMs, endMs: heatmap.framesStartMs + 60 * 3_600_000 };

describe('MapNote', () => {
  beforeEach(() => useMapUiStore.setState({ heatVariable: 'risk' }));

  it('names the heatmap hour while there is a forecast', () => {
    useTimelineStore.setState({ nowMs: range.startMs, selectedMs: null });
    render(<MapNote range={range} heatmaps={[heatmap]} showHeatmap />);
    expect(screen.getByText(/Heatmap: forecast at/)).toBeInTheDocument();
  });

  it('says there is no forecast past the limit (FR-025i)', () => {
    useTimelineStore.setState({ selectedMs: range.startMs + 55 * 3_600_000 });
    render(<MapNote range={range} heatmaps={[heatmap]} showHeatmap />);
    expect(screen.getByText('No forecast for this time yet')).toBeInTheDocument();
  });

  it('only mentions checkpoints when the heatmap is off', () => {
    render(<MapNote range={range} heatmaps={[heatmap]} showHeatmap={false} />);
    expect(screen.getByText('Dots: weather at truck ETA')).toBeInTheDocument();
  });

  const withRain = (byHour: Record<number, number>): DecodedHeatmap => {
    const count = heatmap.cells.length;
    const bytes = new Uint8Array(heatmap.hours * count);
    for (const [hour, byte] of Object.entries(byHour)) bytes[Number(hour) * count] = byte;
    return { ...heatmap, layers: { ...heatmap.layers, rain: { bytes, scale: 0.01, offset: 0 } } };
  };

  it('says when the shown hour is dry and when the most rain is expected', () => {
    useMapUiStore.setState({ heatVariable: 'rain' });
    useTimelineStore.setState({ selectedMs: range.startMs });
    render(<MapNote range={range} heatmaps={[withRain({ 5: 3, 9: 7 })]} showHeatmap />);
    expect(screen.getByText(/No rain in this region at this hour/)).toHaveTextContent(
      /most rain: .+ \(0\.07 in\/hr\)/,
    );
  });

  it('says nothing extra when it rains at the shown hour', () => {
    useMapUiStore.setState({ heatVariable: 'rain' });
    useTimelineStore.setState({ selectedMs: range.startMs + 9 * 3_600_000 });
    render(<MapNote range={range} heatmaps={[withRain({ 9: 7 })]} showHeatmap />);
    expect(screen.queryByText(/No rain in this region/)).not.toBeInTheDocument();
  });

  it('says when no rain is forecast at all', () => {
    useMapUiStore.setState({ heatVariable: 'rain' });
    useTimelineStore.setState({ selectedMs: range.startMs });
    render(<MapNote range={range} heatmaps={[withRain({})]} showHeatmap />);
    expect(screen.getByText(/none forecast in the next 48 h/)).toBeInTheDocument();
  });
});
