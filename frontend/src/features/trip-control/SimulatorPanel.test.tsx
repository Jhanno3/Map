import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SimulatorPanel } from '@/features/trip-control/SimulatorPanel';
import { METERS_PER_MILE } from '@/lib/geo';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';
import { trip as planned } from '@/test/fixtures';

const route = planned.routes[0]!;
const driving: TripView = {
  ...planned,
  clockMode: 'simulated',
  status: 'driving',
  selectedRouteId: route.id,
};
const sim = () => useSimulatorStore.getState().sim!;

beforeEach(() => {
  localStorage.clear();
  useSimulatorStore.setState({ tripId: null, sim: null });
});

describe('SimulatorPanel (T088)', () => {
  it('shows nothing until the trip has a simulator', () => {
    const { container } = render(<SimulatorPanel trip={driving} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('changes the clock speed, stops and runs the clock', async () => {
    useSimulatorStore.getState().attach(driving.id, driving.startMs, 0, 0);
    render(<SimulatorPanel trip={driving} />);
    expect(screen.getByRole('heading', { name: 'Simulator' })).toBeInTheDocument();
    expect(screen.getByLabelText('Simulated time')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '5 min/s' }));
    expect(sim().rate).toBe(300);

    await userEvent.click(screen.getByRole('button', { name: 'Stop clock' }));
    expect(sim().frozen).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Run clock' }));
    expect(sim().frozen).toBe(false);
  });

  it('adds an hour and moves the driving truck along with it', async () => {
    useSimulatorStore.getState().attach(driving.id, driving.startMs, 0, 0);
    render(<SimulatorPanel trip={driving} />);
    await userEvent.click(screen.getByRole('button', { name: '+1 h' }));
    expect(sim().simMs).toBe(driving.startMs + 3_600_000);
    expect(sim().meters).toBeGreaterThan(0);
  });

  it('parks and drags the truck while on the road', async () => {
    useSimulatorStore.getState().attach(driving.id, driving.startMs, 0, 0);
    render(<SimulatorPanel trip={driving} />);

    await userEvent.click(screen.getByRole('button', { name: 'Park truck' }));
    expect(sim().parked).toBe(true);
    expect(screen.getByRole('button', { name: 'Parked · drive on' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Parked · drive on' }));
    expect(sim().parked).toBe(false);

    fireEvent.change(screen.getByLabelText('Move the simulated truck'), {
      target: { value: String(50 * METERS_PER_MILE) },
    });
    expect(sim().meters).toBeCloseTo(50 * METERS_PER_MILE, 0);
    expect(sim().parked).toBe(true);
    expect(screen.getByText('Truck at mile 50')).toBeInTheDocument();
  });

  it('has no park or drag before the trip starts', () => {
    const notStarted = { ...driving, status: 'planned' as const };
    useSimulatorStore.getState().attach(notStarted.id, notStarted.startMs, 0, 0);
    render(<SimulatorPanel trip={notStarted} />);
    expect(screen.queryByRole('button', { name: 'Park truck' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Move the simulated truck')).not.toBeInTheDocument();
    expect(
      screen.getByText(`The truck waits at ${notStarted.originLabel} until you press Start trip.`),
    ).toBeInTheDocument();
  });

  it('folds to its title row in the floating card', async () => {
    useSimulatorStore.getState().attach(driving.id, driving.startMs, 0, 0);
    render(<SimulatorPanel trip={driving} collapsible />);
    const toggle = screen.getByRole('button', { name: /Simulator/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: '+1 h' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Simulated time')).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: '+1 h' })).toBeInTheDocument();
  });
});
