import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import { TripControls } from '@/features/trip-control/TripControls';
import type { CommandInput } from '@/hooks/useTripCommands';
import type { TripView } from '@/mappers/tripMapper';
import { useMapUiStore } from '@/state/mapUiStore';
import { rules, trip as planned } from '@/test/fixtures';

const route = planned.routes[0]!;

function setup(
  trip: TripView,
  extra: { error?: Error; gpsError?: string; outdated?: boolean } = {},
) {
  const send = vi.fn<(input: CommandInput) => void>();
  const ui: ReactNode = (
    <TripControls
      trip={trip}
      viewedRoute={route}
      rules={rules}
      send={send}
      pending={false}
      error={extra.error ?? null}
      gpsError={extra.gpsError ?? null}
      outdated={extra.outdated ?? false}
    />
  );
  render(ui);
  return send;
}

describe('TripControls (T088)', () => {
  it('starts a planned trip on the viewed route', async () => {
    const send = setup(planned);
    expect(screen.getByRole('status')).toHaveTextContent('Planned');
    await userEvent.click(
      screen.getByRole('button', { name: `Start trip on Route ${route.letter}` }),
    );
    expect(send).toHaveBeenCalledWith({ command: 'start', routeId: route.id });
  });

  it('waits for a new plan before starting once the form was changed', () => {
    setup(planned, { outdated: true });
    expect(
      screen.getByRole('button', { name: `Start trip on Route ${route.letter}` }),
    ).toBeDisabled();
  });

  it('pauses a driving trip', async () => {
    const send = setup({ ...planned, status: 'driving', selectedRouteId: route.id });
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(send).toHaveBeenCalledWith({ command: 'pause' });
  });

  it('shows an auto-pause and how it ends, and resumes', async () => {
    const send = setup({
      ...planned,
      status: 'paused',
      pauses: [{ startMs: planned.startMs, endMs: null, trigger: 'auto', position: [0, 0] }],
      events: ['auto_paused'],
    });
    expect(screen.getByRole('status')).toHaveTextContent('Paused · auto');
    expect(screen.getByText(/more than 1 mile resumes/)).toBeInTheDocument();
    expect(screen.getByText(/stayed within 1 mile for over an hour/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(send).toHaveBeenCalledWith({ command: 'resume' });
  });

  it('shows the safe-place advice when blocked, with Check again (FR-033)', async () => {
    const send = setup({
      ...planned,
      status: 'blocked',
      recommendation: { ...planned.recommendation, blocked: true, advice: 'Find a safe place.' },
      events: ['blocked'],
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Find a safe place.');
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(send).toHaveBeenCalledWith({ command: 'check-again' });
  });

  it('offers the alternatives: switch to one, or keep the current route (FR-032)', async () => {
    const alternative = {
      ...planned.routes[1]!,
      id: 'alt-1',
      letter: '1',
      generation: 1,
      eligible: true,
      rank: 1,
    };
    const send = setup({
      ...planned,
      status: 'driving',
      selectedRouteId: route.id,
      alternatives: [alternative],
    });
    expect(screen.getByRole('heading', { name: 'Routes from here' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^1\./ }));
    expect(useMapUiStore.getState().viewedRouteId).toBe('alt-1');
    await userEvent.click(screen.getByRole('button', { name: 'Switch to 1' }));
    expect(send).toHaveBeenCalledWith({ command: 'select-route', routeId: 'alt-1' });
    await userEvent.click(screen.getByRole('button', { name: `Keep Route ${route.letter}` }));
    expect(send).toHaveBeenCalledWith({ command: 'select-route', routeId: route.id });
  });

  it('has nothing to press once completed, and shows command and GPS problems', () => {
    setup(
      { ...planned, status: 'completed' },
      { error: new Error('Server said no.'), gpsError: 'Location access was denied.' },
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Server said no.');
    expect(screen.getByText('Location access was denied.')).toBeInTheDocument();
  });
});
