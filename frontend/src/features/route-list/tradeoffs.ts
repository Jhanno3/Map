import { formatDuration, formatMiles } from '@/lib/format';
import type { RouteView } from '@/mappers/tripMapper';

/** Routes in the order they were ranked (#1 first); routes that cannot be driven go last. */
export function byRank(routes: RouteView[]): RouteView[] {
  const order = (r: RouteView) => (r.eligible && r.rank !== null ? r.rank : Infinity);
  return [...routes].sort((a, b) => order(a) - order(b) || a.letter.localeCompare(b.letter));
}

function risk(value: number | null) {
  return value === null ? '—' : value.toFixed(2);
}

/** What a faster route loses on, in the order the ranking looks at it (FR-016). */
function lostOn(route: RouteView, best: RouteView): string | null {
  if (!route.eligible) return 'crosses No Travel conditions';
  if (route.severeMiles > best.severeMiles)
    return `has more Severe miles (${formatMiles(route.severeMiles)} vs ${formatMiles(best.severeMiles)})`;
  if (route.highMiles > best.highMiles)
    return `has more High miles (${formatMiles(route.highMiles)} vs ${formatMiles(best.highMiles)})`;
  if ((route.averageRisk ?? 0) > (best.averageRisk ?? 0))
    return `has a higher average risk (${risk(route.averageRisk)} vs ${risk(best.averageRisk)})`;
  return null;
}

/**
 * One line per route that is faster than the recommended one, saying why it still lost: the
 * server's explanation only compares the winner with the runner-up.
 */
export function fasterButRiskier(routes: RouteView[], recommendedId: string | null): string[] {
  const best = routes.find((r) => r.id === recommendedId);
  if (!best) return [];
  return byRank(routes).flatMap((r) => {
    if (r.id === best.id || r.travelSeconds >= best.travelSeconds) return [];
    const reason = lostOn(r, best);
    if (!reason) return [];
    const times = `${formatDuration(r.travelSeconds)} vs ${formatDuration(best.travelSeconds)}`;
    return [`Route ${r.letter} is faster (${times}) but ${reason}.`];
  });
}
