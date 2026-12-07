import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { MapToolbar } from '@/features/map/MapToolbar';
import { useMapUiStore } from '@/state/mapUiStore';
import { rules } from '@/test/fixtures';

describe('MapToolbar', () => {
  beforeEach(() => useMapUiStore.setState({ showHeatmap: true, heatVariable: 'risk' }));

  it('shows the automatic interval as read-only (FR-006)', () => {
    render(<MapToolbar rules={rules} intervalMiles={25} />);
    expect(screen.getByRole('button', { name: '25 mi' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '10 mi' })).toBeDisabled();
  });

  it('shows the legend from the risk rules', () => {
    render(<MapToolbar rules={rules} intervalMiles={null} />);
    for (const l of rules.levels) expect(screen.getByText(l.name)).toBeInTheDocument();
  });

  it('toggles the heatmap and switches its variable (FR-024)', async () => {
    render(<MapToolbar rules={rules} intervalMiles={25} />);
    await userEvent.click(screen.getByRole('button', { name: 'Wind' }));
    expect(useMapUiStore.getState().heatVariable).toBe('wind');
    await userEvent.click(screen.getByRole('button', { name: 'Heatmap on' }));
    expect(useMapUiStore.getState().showHeatmap).toBe(false);
    expect(screen.queryByRole('button', { name: 'Wind' })).not.toBeInTheDocument();
  });
});
