import type { RiskRulesDTO } from '@/api/types';
import type { TripView } from '@/mappers/tripMapper';
import { useMapUiStore } from '@/state/mapUiStore';

import { RouteCard } from './RouteCard';
import { byRank } from './tradeoffs';
import { WhyPanel } from './WhyPanel';

interface RouteListProps {
  trip: TripView;
  rules: RiskRulesDTO;
  activeRouteId: string;
}

export function RouteList({ trip, rules, activeRouteId }: RouteListProps) {
  const viewRoute = useMapUiStore((s) => s.viewRoute);
  const notice =
    trip.routeNotice ??
    (trip.routes.length < 3
      ? `Only ${trip.routes.length} distinct route(s) exist between these places.`
      : null);
  return (
    <>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">{trip.routes.length} route options</h2>
        <span className="text-muted">ranked by rules</span>
      </div>
      {notice && <p className="text-xs text-muted">{notice}</p>}
      {byRank(trip.routes).map((r) => (
        <RouteCard
          key={r.id}
          route={r}
          rules={rules}
          active={r.id === activeRouteId}
          onSelect={() => viewRoute(r.id)}
        />
      ))}
      <WhyPanel recommendation={trip.recommendation} routes={trip.routes} />
    </>
  );
}
