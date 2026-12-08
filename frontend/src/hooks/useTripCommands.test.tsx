import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import type { TripDTO } from '@/api/types';
import {
  commandBody,
  drivenRoute,
  tripNowMs,
  truckNow,
  useTripCommands,
} from '@/hooks/useTripCommands';
import { tripKey } from '@/hooks/useTripQueries';
import { METERS_PER_MILE } from '@/lib/geo';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';
import { trip as planned, tripDto } from '@/test/fixtures';

const sendTripCommand = vi.fn();
vi.mock('@/api/trips', () => ({
  sendTripCommand: (...args: unknown[]) => sendTripCommand(...args) as unknown,
  getTrip: vi.fn(),
  getHeatmap: vi.fn(),
  planTrip: vi.fn(),
}));

const [first, second] = planned.routes;
const simulated: TripView = { ...planned, clockMode: 'simulated' };
const NOW = Date.UTC(2026, 11, 8, 18);

beforeEach(() => {
  localStorage.clear();
  useSimulatorStore.setState({ tripId: null, sim: null });
  sendTripCommand.mockReset();
});

describe('drivenRoute', () => {
  it('is the selected route, else the recommended one, else the first', () => {
    expect(drivenRoute({ ...planned, selectedRouteId: second!.id })?.id).toBe(second!.id);
    expect(drivenRoute(planned)?.id).toBe(planned.recommendation.routeId);
    const noPick = {
      ...planned,
      selectedRouteId: null,
      recommendation: { ...planned.recommendation, routeId: null },
    };
    expect(drivenRoute(noPick)?.id).toBe(first!.id);
    expect(drivenRoute({ ...planned, routes: [] })).toBeNull();
  });
});

describe('trip time and truck position', () => {
  it('uses the wall clock for a live trip and has no truck without GPS', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    expect(tripNowMs(planned)).toBe(NOW);
    expect(truckNow(planned)).toBeNull();
    vi.restoreAllMocks();
  });

  it("uses the simulator's clock and truck for a simulated trip", () => {
    useSimulatorStore.getState().attach(simulated.id, NOW, 10 * METERS_PER_MILE, 0);
    expect(tripNowMs(simulated)).toBe(NOW);
    const truck = truckNow(simulated);
    expect(truck).toHaveLength(2);
    expect(truck).not.toEqual(drivenRoute(simulated)!.path[0]);
  });

  it("ignores another trip's simulator", () => {
    useSimulatorStore.getState().attach('other', NOW - 5000, 0, 0);
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    expect(tripNowMs(simulated)).toBe(NOW);
    expect(truckNow(simulated)).toBeNull();
    vi.restoreAllMocks();
  });

  it('builds the command body with the time, the truck and the route', () => {
    useSimulatorStore.getState().attach(simulated.id, NOW, 0, 0);
    const body = commandBody(simulated, { command: 'start', routeId: second!.id });
    expect(body.observed_at).toBe(new Date(NOW).toISOString());
    expect(body.position).toEqual({ lat: expect.any(Number), lon: expect.any(Number) });
    expect(body.route_id).toBe(second!.id);

    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    expect(commandBody(planned, { command: 'pause' })).toEqual({
      observed_at: new Date(NOW).toISOString(),
    });
    vi.restoreAllMocks();
  });
});

describe('useTripCommands (T084)', () => {
  function setup(trip: TripView | null) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const hook = renderHook(() => useTripCommands(trip), { wrapper });
    return { client, ...hook };
  }

  it('sends the command and puts the answer in the trip query', async () => {
    const answer: TripDTO = { ...tripDto, status: 'paused' };
    sendTripCommand.mockResolvedValue(answer);
    const { client, result } = setup(planned);

    act(() => result.current.send({ command: 'pause' }));

    await waitFor(() => expect(client.getQueryData(tripKey(planned.id))).toEqual(answer));
    expect(sendTripCommand).toHaveBeenCalledWith(
      planned.id,
      'pause',
      expect.objectContaining({ observed_at: expect.any(String) }),
    );
    expect(result.current.error).toBeNull();
  });

  it("moves the simulated truck to the server's mile after a start or a route switch", async () => {
    useSimulatorStore.getState().attach(simulated.id, NOW, 0, 0);
    sendTripCommand.mockResolvedValue({ ...tripDto, status: 'driving', progress_miles: 12 });
    const { result } = setup(simulated);

    act(() => result.current.send({ command: 'select-route', routeId: second!.id }));

    await waitFor(() =>
      expect(useSimulatorStore.getState().sim!.meters).toBeCloseTo(12 * METERS_PER_MILE),
    );
  });

  it('leaves the simulated truck alone after other commands', async () => {
    useSimulatorStore.getState().attach(simulated.id, NOW, 0, 0);
    sendTripCommand.mockResolvedValue({ ...tripDto, progress_miles: 12 });
    const { client, result } = setup(simulated);

    act(() => result.current.send({ command: 'positions' }));

    await waitFor(() => expect(client.getQueryData(tripKey(tripDto.id))).toBeDefined());
    expect(useSimulatorStore.getState().sim!.meters).toBe(0);
  });

  it('reports a failure', async () => {
    sendTripCommand.mockRejectedValue(new Error('down'));
    const { result } = setup(planned);
    act(() => result.current.send({ command: 'resume' }));
    await waitFor(() => expect(result.current.error?.message).toBe('down'));
  });

  it('sends nothing without a trip', () => {
    const { result } = setup(null);
    act(() => result.current.send({ command: 'pause' }));
    expect(sendTripCommand).not.toHaveBeenCalled();
  });
});
