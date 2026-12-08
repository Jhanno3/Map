import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Timeline } from '@/features/timeline/Timeline';
import { useTimelineStore } from '@/state/timelineStore';

const H = 3_600_000;
const START = Date.parse('2026-12-08T12:00:00Z');
const range = { startMs: START, endMs: START + 10 * H };

function setup(forecastLimitMs = START + 48 * H) {
  return render(
    <Timeline range={range} forecastLimitMs={forecastLimitMs} forecastLimitMile={420} />,
  );
}

describe('Timeline', () => {
  beforeEach(() => {
    useTimelineStore.setState({ nowMs: START + 2 * H, selectedMs: null, playing: false });
  });

  it('shows LIVE and colors the past grey up to the live point', () => {
    const { container } = setup();
    expect(screen.getByText('LIVE')).toBeInTheDocument();
    expect(container.querySelector('[data-part="past"]')).toHaveStyle({ width: '20.000%' });
    expect(container.querySelector('[data-part="forecast"]')).toHaveStyle({ width: '80.000%' });
  });

  it('shows how far the forecast reaches when it ends before arrival (FR-025h)', () => {
    setup(START + 6 * H);
    expect(screen.getByText(/Forecast to mile 420/)).toBeInTheDocument();
  });

  it('dragging leaves live mode and Back to live returns', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('Trip timeline'), {
      target: { value: String(START + 7 * H) },
    });
    expect(useTimelineStore.getState().selectedMs).toBe(START + 7 * H);
    expect(screen.getByText(/\+7h/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back to live' }));
    expect(useTimelineStore.getState().selectedMs).toBeNull();
    expect(screen.getByText('LIVE')).toBeInTheDocument();
  });

  it('moves one hour per arrow key and stays inside the trip', () => {
    setup();
    const slider = screen.getByLabelText('Trip timeline');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(useTimelineStore.getState().selectedMs).toBe(START + 3 * H);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(useTimelineStore.getState().selectedMs).toBe(START);
    fireEvent.keyDown(slider, { key: 'Tab' });
    expect(useTimelineStore.getState().selectedMs).toBe(START);
  });

  it('toggles playback', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Play timeline' }));
    expect(useTimelineStore.getState().playing).toBe(true);
    expect(screen.getByRole('button', { name: 'Pause timeline' })).toBeInTheDocument();
  });

  it('draws each pause as a band, an open one up to now (FR-036)', () => {
    const { container } = render(
      <Timeline
        range={range}
        forecastLimitMs={START + 48 * H}
        forecastLimitMile={420}
        pauses={[
          { startMs: START, endMs: START + H, trigger: 'manual' },
          { startMs: START + H, endMs: null, trigger: 'auto' },
        ]}
      />,
    );
    const bands = container.querySelectorAll('[data-part="pause"]');
    expect(bands).toHaveLength(2);
    expect(bands[0]).toHaveStyle({ left: '0.000%', width: '10.000%' });
    expect(bands[1]).toHaveStyle({ left: '10.000%', width: '10.000%' }); // now is START + 2 h
  });
});
