import { act, renderHook } from '@testing-library/react';

import { SAVED_TRIP_KEY, useSavedTripId } from '@/hooks/useSavedTripId';

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('useSavedTripId', () => {
  it('starts with the trip saved by an earlier visit', () => {
    window.localStorage.setItem(SAVED_TRIP_KEY, 'trip-1');
    const { result } = renderHook(() => useSavedTripId());
    expect(result.current[0]).toBe('trip-1');
  });

  it('saves a new trip and forgets it on null', () => {
    const { result } = renderHook(() => useSavedTripId());
    expect(result.current[0]).toBeNull();

    act(() => result.current[1]('trip-2'));
    expect(result.current[0]).toBe('trip-2');
    expect(window.localStorage.getItem(SAVED_TRIP_KEY)).toBe('trip-2');

    act(() => result.current[1](null));
    expect(result.current[0]).toBeNull();
    expect(window.localStorage.getItem(SAVED_TRIP_KEY)).toBeNull();
  });

  it('keeps working when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useSavedTripId());
    expect(result.current[0]).toBeNull();
    act(() => result.current[1]('trip-3'));
    expect(result.current[0]).toBe('trip-3');
  });
});
