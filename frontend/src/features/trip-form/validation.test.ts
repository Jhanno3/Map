import { validateTripForm, type TripFormValues } from '@/features/trip-form/validation';

const NOW = Date.parse('2026-12-08T10:00:00');
const valid: TripFormValues = {
  origin: { label: 'Dallas', lat: 32.7, lon: -96.8 },
  destination: { label: 'Denver', lat: 39.7, lon: -105 },
  departure: '2026-12-08T11:00',
  loadLb: 42000,
};

describe('validateTripForm (FR-001..FR-004)', () => {
  it('accepts a valid trip', () => {
    expect(validateTripForm(valid, NOW)).toEqual({});
  });

  it('requires origin and destination picked from suggestions', () => {
    const errors = validateTripForm({ ...valid, origin: null, destination: null }, NOW);
    expect(errors.origin).toBeDefined();
    expect(errors.destination).toBeDefined();
  });

  it('rejects the same place for origin and destination', () => {
    expect(validateTripForm({ ...valid, destination: valid.origin }, NOW).destination).toMatch(
      /different/,
    );
  });

  it('rejects a missing or past departure', () => {
    expect(validateTripForm({ ...valid, departure: '' }, NOW).departure).toBeDefined();
    expect(validateTripForm({ ...valid, departure: '2026-12-08T09:00' }, NOW).departure).toMatch(
      /past/,
    );
  });

  it.each([0, 80_001, 1.5])('rejects load %s lb', (loadLb) => {
    expect(validateTripForm({ ...valid, loadLb }, NOW).loadLb).toBeDefined();
  });

  it.each([1, 80_000])('accepts load %s lb', (loadLb) => {
    expect(validateTripForm({ ...valid, loadLb }, NOW).loadLb).toBeUndefined();
  });
});
