import { truckOnMap } from '@/features/map/truckOnMap';
import { drivenRoute } from '@/hooks/useTripCommands';
import { headingAt, METERS_PER_MILE, pointAtMeters } from '@/lib/geo';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';
import { trip as planned } from '@/test/fixtures';

const route = drivenRoute(planned)!;
const at = (meters: number) => pointAtMeters(route.path, route.cumMeters, meters);

beforeEach(() => {
  localStorage.clear();
  useSimulatorStore.setState({ tripId: null, sim: null });
});

describe('truckOnMap', () => {
  it("follows the simulator's truck on a simulated trip on the road, facing the road", () => {
    const driving: TripView = { ...planned, clockMode: 'simulated', status: 'driving' };
    useSimulatorStore.getState().attach(driving.id, driving.startMs, 30 * METERS_PER_MILE, 0);

    const truck = truckOnMap(driving)!;

    expect(truck.position).toEqual(at(30 * METERS_PER_MILE));
    expect(truck.mile).toBeCloseTo(30);
    expect(truck.heading).toBeCloseTo(headingAt(route.path, route.cumMeters, 30 * METERS_PER_MILE));
  });

  it("uses the server's mile for a live trip, or before a simulated trip starts", () => {
    useSimulatorStore.getState().attach(planned.id, planned.startMs, 99 * METERS_PER_MILE, 0);
    const live = { ...planned, status: 'driving' as const, progressMiles: 12 };
    expect(truckOnMap(live)!.position).toEqual(at(12 * METERS_PER_MILE));

    const notStarted = { ...planned, clockMode: 'simulated' as const, progressMiles: 0 };
    expect(truckOnMap(notStarted)!.position).toEqual(route.path[0]);
  });

  it("ignores another trip's simulator", () => {
    useSimulatorStore.getState().attach('other', planned.startMs, 99 * METERS_PER_MILE, 0);
    const driving = { ...planned, clockMode: 'simulated' as const, status: 'driving' as const };
    expect(truckOnMap(driving)!.mile).toBe(planned.progressMiles);
  });

  it('has no truck without a route', () => {
    expect(truckOnMap({ ...planned, routes: [] })).toBeUndefined();
  });
});
