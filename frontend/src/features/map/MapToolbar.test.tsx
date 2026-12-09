import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { MapToolbar } from '@/features/map/MapToolbar';
import { useMapUiStore } from '@/state/mapUiStore';
import { rules } from '@/test/fixtures';

describe('MapToolbar', () => {
  beforeEach(() => useMapUiStore.setState({ showHeatmap: true, heatVariable: 'risk' }));

  it('states the automatic interval as text, not as buttons (FR-006)', () => {
    render(<MapToolbar rules={rules} intervalMiles={25} />);
    expect(screen.getByText(/Checkpoint every/)).toHaveTextContent(
      'Checkpoint every 25 mi · set by trip length',
    );
    expect(screen.queryByRole('button', { name: /mi$/ })).not.toBeInTheDocument();
  });

  it('shows the route risk legend from the risk rules', () => {
    render(<MapToolbar rules={rules} intervalMiles={null} />);
    expect(screen.getByText('Route risk')).toBeInTheDocument();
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
