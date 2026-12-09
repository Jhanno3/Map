import {
  advance,
  catchUp,
  initialSim,
  type Motion,
  placeAt,
  tick,
  truckMoves,
} from '@/lib/simulator';

const T0 = Date.UTC(2026, 11, 8, 13);
const DRIVING: Motion = { moving: true, mps: 25, maxMeters: 100_000 };
const STILL: Motion = { ...DRIVING, moving: false };

describe('simulator clock', () => {
  it('stops at its limit, so it never runs past the weather forecasts', () => {
    const limited = { ...STILL, maxSimMs: T0 + 30 * 60_000 };
    const s = advance(initialSim(T0), 3600, limited);
    expect(s.simMs).toBe(T0 + 30 * 60_000);
    expect(s.atLimit).toBe(true);
    expect(advance(s, 3600, limited)).toBe(s);
    expect(advance(initialSim(T0), 60, limited).atLimit).toBe(false);
  });

  it('starts at the given time, at the given meters, running at 60x', () => {
    expect(initialSim(T0, 500)).toEqual({
      simMs: T0,
      meters: 500,
      rate: 60,
      frozen: false,
      parked: false,
    });
  });

  it('turns real time into trip time at its rate', () => {
    const s = tick(initialSim(T0), 1000, STILL);
    expect(s.simMs).toBe(T0 + 60_000);
    expect(tick({ ...initialSim(T0), rate: 300 }, 2000, STILL).simMs).toBe(T0 + 600_000);
  });

  it('stays still while frozen', () => {
    const frozen = { ...initialSim(T0), frozen: true };
    expect(tick(frozen, 5000, DRIVING)).toBe(frozen);
  });

  it('never goes back', () => {
    const s = initialSim(T0);
    expect(advance(s, -10, DRIVING)).toBe(s);
    expect(catchUp(s, T0 - 1)).toBe(s);
    expect(catchUp(s, T0 + 5).simMs).toBe(T0 + 5);
  });
});

describe('simulated truck', () => {
  it('drives at the route speed while moving, and stops at the end', () => {
    expect(advance(initialSim(T0), 60, DRIVING).meters).toBe(1500);
    expect(advance(initialSim(T0, 99_000), 3600, DRIVING).meters).toBe(100_000);
  });

  it('holds while not moving, but the clock still runs (+1 h while parked)', () => {
    const s = advance(initialSim(T0, 800), 3600, STILL);
    expect(s.meters).toBe(800);
    expect(s.simMs).toBe(T0 + 3_600_000);
  });

  it('parks where it is dragged, inside the route', () => {
    expect(placeAt(initialSim(T0), 4200, 10_000)).toMatchObject({ meters: 4200, parked: true });
    expect(placeAt(initialSim(T0), -5, 10_000).meters).toBe(0);
    expect(placeAt(initialSim(T0), 20_000, 10_000).meters).toBe(10_000);
  });

  it.each([
    ['driving', null, false, true],
    ['driving', null, true, false],
    ['paused', 'auto', false, true],
    ['paused', 'manual', false, false],
    ['planned', null, false, false],
    ['blocked', null, false, false],
    ['completed', null, false, false],
  ] as const)('%s (pause %s, parked %s) moves: %s', (status, trigger, parked, moves) => {
    expect(truckMoves(status, trigger, parked)).toBe(moves);
  });
});
