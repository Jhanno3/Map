import { type Motion } from '@/lib/simulator';
import { useSimulatorStore } from '@/state/simulatorStore';

const T0 = Date.UTC(2026, 11, 8, 13);
const MOVING: Motion = { moving: true, mps: 20, maxMeters: 1_000_000 };
const state = () => useSimulatorStore.getState();

beforeEach(() => {
  localStorage.clear();
  useSimulatorStore.setState({ tripId: null, sim: null });
});

describe('simulator store (FR-034, FR-035)', () => {
  it('does nothing before a trip is attached', () => {
    state().tick(1000, MOVING);
    state().advanceHour(MOVING);
    state().setRate(300);
    state().setFrozen(true);
    state().setParked(true);
    state().placeAt(10, 100);
    state().syncMeters(5);
    expect(state().sim).toBeNull();
  });

  it('starts a new simulator for a trip, at the trip start and the given meters', () => {
    state().attach('t1', T0, 500, 0);
    expect(state().tripId).toBe('t1');
    expect(state().sim).toEqual({ simMs: T0, meters: 500, rate: 60, frozen: false, parked: false });
  });

  it('keeps the same trip simulator on attach, never earlier than the server last saw', () => {
    state().attach('t1', T0, 0, 0);
    state().setRate(300);
    state().attach('t1', T0, 0, T0 + 60_000);
    expect(state().sim).toMatchObject({ simMs: T0 + 60_000, rate: 300 });
  });

  it('starts over for a different trip', () => {
    state().attach('t1', T0, 0, 0);
    state().setRate(300);
    state().attach('t2', T0 + 1000, 0, 0);
    expect(state().tripId).toBe('t2');
    expect(state().sim).toMatchObject({ simMs: T0 + 1000, rate: 60 });
  });

  it('runs the clock and moves the truck', () => {
    state().attach('t1', T0, 0, 0);
    state().tick(1000, MOVING); // 1 s real at 60× = 60 s of trip time
    expect(state().sim).toMatchObject({ simMs: T0 + 60_000, meters: 1200 });
    state().advanceHour({ ...MOVING, moving: false });
    expect(state().sim).toMatchObject({ simMs: T0 + 60_000 + 3_600_000, meters: 1200 });
  });

  it('stops the clock, parks, places and syncs the truck', () => {
    state().attach('t1', T0, 0, 0);
    state().setFrozen(true);
    state().tick(1000, MOVING);
    expect(state().sim!.simMs).toBe(T0);
    state().setParked(true);
    expect(state().sim!.parked).toBe(true);
    state().setParked(false);
    state().placeAt(5000, 4000);
    expect(state().sim).toMatchObject({ meters: 4000, parked: true });
    state().syncMeters(250);
    expect(state().sim!.meters).toBe(250);
  });

  it('is kept in localStorage so a reload continues the same trip', () => {
    state().attach('t1', T0, 0, 0);
    const saved = JSON.parse(localStorage.getItem('truck-routing.simulator')!) as {
      state: { tripId: string; sim: { simMs: number } };
    };
    expect(saved.state.tripId).toBe('t1');
    expect(saved.state.sim.simMs).toBe(T0);
  });
});
