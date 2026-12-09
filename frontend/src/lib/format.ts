const HOUR_MS = 3_600_000;

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** "Wed Dec 9, 14:05" in the browser's time zone: the date too, since trips and pauses span days. */
export function formatClock(date: Date): string {
  const part = (options: Intl.DateTimeFormatOptions) => date.toLocaleString('en-US', options);
  const time = part({ hour: '2-digit', minute: '2-digit', hour12: false });
  return `${part({ weekday: 'short' })} ${part({ month: 'short' })} ${part({ day: 'numeric' })}, ${time}`;
}

/** "+3h 20m" from a start time. */
export function formatOffset(fromMs: number, toMs: number): string {
  const minutes = Math.round((toMs - fromMs) / 60_000);
  const sign = minutes < 0 ? '−' : '+';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `${sign}${h}h` : `${sign}${h}h ${String(m).padStart(2, '0')}m`;
}

export const formatMiles = (miles: number) => Math.round(miles).toLocaleString('en-US');
export const formatPounds = (lb: number) => `${lb.toLocaleString('en-US')} lb`;
export const hoursBetween = (fromMs: number, toMs: number) => (toMs - fromMs) / HOUR_MS;

/** Value for <input type="datetime-local"> in local time. */
export function toDateTimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
