import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CheckpointTable } from '@/features/checkpoints/CheckpointTable';
import { useMapUiStore } from '@/state/mapUiStore';
import { rules, trip } from '@/test/fixtures';

describe('CheckpointTable', () => {
  const route = trip.routes[0]!;

  it('lists every checkpoint with its risk and reason', () => {
    render(<CheckpointTable route={route} rules={rules} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(route.checkpoints.length);
    expect(screen.getAllByText('No Travel').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/load 42,000 lb/).length).toBeGreaterThan(0);
  });

  it('lets keyboard users reach the scrolling list (WCAG 2.1.1)', async () => {
    render(<CheckpointTable route={route} rules={rules} />);
    await userEvent.tab();
    expect(
      screen.getByRole('region', { name: `Checkpoint list, Route ${route.letter}` }),
    ).toHaveFocus();
  });

  it('selects a checkpoint when its row is clicked', async () => {
    render(<CheckpointTable route={route} rules={rules} />);
    const row = screen.getAllByRole('row')[4]!;
    await userEvent.click(within(row).getAllByRole('cell')[0]!);
    expect(useMapUiStore.getState().selectedCheckpoint).toBe(3);
    expect(row).toHaveAttribute('aria-selected', 'true');
  });

  it('shows "no forecast yet" when a checkpoint has no weather', () => {
    const noForecast = {
      ...route,
      checkpoints: [{ ...route.checkpoints[0]!, weather: null, level: null, reason: '' }],
    };
    render(<CheckpointTable route={noForecast} rules={rules} />);
    expect(screen.getByText('no forecast yet')).toBeInTheDocument();
    expect(screen.getByText('No forecast yet')).toBeInTheDocument();
  });
});
