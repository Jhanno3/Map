import { drivenRoute } from '@/hooks/useTripCommands';
import { headingAt, METERS_PER_MILE, pointAtMeters } from '@/lib/geo';
import type { TripView } from '@/mappers/tripMapper';
import { useSimulatorStore } from '@/state/simulatorStore';

import type { TruckMarker } from './layers';

/**
 * Where the truck is on the route it drives, and which way it faces: the simulator's truck on a
 * simulated trip on the road (FR-034), else the server's last known mile.
 */
export function truckOnMap(trip: TripView): TruckMarker | undefined {
  const route = drivenRoute(trip);
  if (!route || route.path.length === 0) return undefined;
  const { tripId, sim } = useSimulatorStore.getState();
  const simulated = trip.clockMode === 'simulated' && trip.status !== 'planned';
  const meters =
    simulated && tripId === trip.id && sim ? sim.meters : trip.progressMiles * METERS_PER_MILE;
  return {
    position: pointAtMeters(route.path, route.cumMeters, meters),
    mile: meters / METERS_PER_MILE,
    heading: headingAt(route.path, route.cumMeters, meters),
  };
}
