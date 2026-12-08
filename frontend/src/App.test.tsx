import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { App } from '@/App';

// MapLibre needs WebGL, which jsdom does not have.
vi.mock('@/features/map/MapView', () => ({ MapView: () => <div data-testid="map" /> }));

describe('App', () => {
  it('plans the sample trip and shows routes, recommendation and checkpoints', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Route planner' })).toBeInTheDocument();
    expect(await screen.findByText('No trip yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Plan route' }));

    expect(await screen.findByText('3 route options', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('RECOMMENDED')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Why route C' })).toBeInTheDocument();
    expect(screen.getByText(/Checkpoints · Route C/)).toBeInTheDocument();

    await userEvent.click(screen.getByText('US-287 direct'));
    expect(screen.getByText(/Checkpoints · Route A/)).toBeInTheDocument();
  });

  it('shows field errors instead of planning when the form is invalid', async () => {
    render(<App />);
    const origin = await screen.findByRole('combobox', { name: 'Origin' });
    await userEvent.clear(origin);
    await userEvent.click(screen.getByRole('button', { name: 'Plan route' }));
    expect(screen.getByText('Choose an origin from the suggestions.')).toBeInTheDocument();
  });

  it('plans a simulated trip, starts it and shows the simulator (US4)', async () => {
    localStorage.clear();
    render(<App />);
    await userEvent.selectOptions(
      await screen.findByLabelText('Truck position source'),
      'simulated',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Plan route' }));
    expect(await screen.findByText('3 route options', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Simulator' })).toBeInTheDocument();

    // phones fold the route cards away; the toggle says whether they are shown (T092)
    const toggle = screen.getByRole('button', { name: 'Show 3 routes and why' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide routes' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await userEvent.click(screen.getByRole('button', { name: /^Start trip on Route/ }));

    expect(await screen.findByText('Driving', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Park truck' })).toBeInTheDocument();

    // on the road the planner folds to the left; the driver can open and hide it again
    const reopen = screen.getByRole('button', { name: /Open route planner/ });
    expect(reopen).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(reopen);
    await userEvent.click(screen.getByRole('button', { name: 'Hide route planner' }));
    expect(screen.getByRole('button', { name: /Open route planner/ })).toBeInTheDocument();
    // the driving controls stay reachable the whole time
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });
});
