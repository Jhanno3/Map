import { act, renderHook } from '@testing-library/react';

import { onTheRoad, usePlannerPanel } from '@/pages/plannerPanel';

describe('onTheRoad', () => {
  it('is true while driving, paused or blocked', () => {
    expect(['driving', 'paused', 'blocked'].every((s) => onTheRoad(s as never))).toBe(true);
    expect(onTheRoad('planned')).toBe(false);
    expect(onTheRoad('completed')).toBe(false);
  });
});

describe('usePlannerPanel', () => {
  it('is open while planning and folds away once on the road', () => {
    const { result, rerender } = renderHook(({ driving }) => usePlannerPanel('t1', driving), {
      initialProps: { driving: false },
    });
    expect(result.current.open).toBe(true);
    rerender({ driving: true });
    expect(result.current.open).toBe(false);
  });

  it("keeps the driver's choice until the trip starts, ends or changes", () => {
    const { result, rerender } = renderHook(({ id, driving }) => usePlannerPanel(id, driving), {
      initialProps: { id: 't1', driving: true },
    });
    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);
    rerender({ id: 't1', driving: true });
    expect(result.current.open).toBe(true);

    rerender({ id: 't1', driving: false }); // the trip ended: back to the planner
    expect(result.current.open).toBe(true);
    rerender({ id: 't2', driving: true }); // a new trip on the road folds it again
    expect(result.current.open).toBe(false);
  });

  it('works before any trip exists', () => {
    const { result } = renderHook(() => usePlannerPanel(null, false));
    expect(result.current.open).toBe(true);
  });
});
