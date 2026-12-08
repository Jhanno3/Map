import {
  eventMessage,
  pauseHint,
  primaryAction,
  statusLabel,
} from '@/features/trip-control/tripStatus';
import type { PauseView } from '@/mappers/tripMapper';

const pause = (trigger: 'manual' | 'auto', endMs: number | null = null): PauseView => ({
  startMs: 0,
  endMs,
  trigger,
  position: [0, 0],
});

describe('trip status wording', () => {
  it('names each status, and which kind of pause', () => {
    expect(statusLabel({ status: 'planned', pauses: [] })).toBe('Planned');
    expect(statusLabel({ status: 'driving', pauses: [pause('auto', 5)] })).toBe('Driving');
    expect(statusLabel({ status: 'paused', pauses: [pause('auto')] })).toBe('Paused · auto');
    expect(statusLabel({ status: 'paused', pauses: [pause('manual')] })).toBe('Paused · manual');
    expect(statusLabel({ status: 'blocked', pauses: [] })).toBe('Blocked');
  });

  it('offers one action per status', () => {
    expect(primaryAction('planned')).toBe('start');
    expect(primaryAction('driving')).toBe('pause');
    expect(primaryAction('paused')).toBe('resume');
    expect(primaryAction('blocked')).toBe('check-again');
    expect(primaryAction('completed')).toBeNull();
  });

  it('tells how an auto-pause ends, and that a manual one waits for the driver (FR-030)', () => {
    expect(pauseHint({ status: 'paused', pauses: [pause('auto')] })).toMatch(/more than 1 mile/);
    expect(pauseHint({ status: 'paused', pauses: [pause('manual')] })).toMatch(/Press Resume/);
    expect(pauseHint({ status: 'driving', pauses: [] })).toBeNull();
  });

  it('explains every event', () => {
    expect(eventMessage('auto_paused')).toMatch(/over an hour/);
    expect(eventMessage('alternatives_offered')).toMatch(/3 new routes/);
    expect(eventMessage('completed')).toMatch(/destination/);
  });
});
