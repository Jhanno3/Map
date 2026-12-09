import type { DecidingCriterion } from '@/api/types';
import { Panel } from '@/components/Panel';
import type { RecommendationView, RouteView } from '@/mappers/tripMapper';

import { fasterButRiskier } from './tradeoffs';

const CRITERIA: { key: DecidingCriterion; label: string }[] = [
  { key: 'severe_miles', label: 'Fewest Severe miles' },
  { key: 'high_miles', label: 'Fewest High miles' },
  { key: 'average_risk', label: 'Lowest average risk' },
  { key: 'travel_time', label: 'Shortest travel time' },
];

export function WhyPanel({
  recommendation,
  routes = [],
}: {
  recommendation: RecommendationView;
  /** every route, to say why a faster one still lost */
  routes?: RouteView[];
}) {
  if (recommendation.blocked) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-2 rounded-xl border border-[#A46BE8] bg-[#1D1726] px-4 py-3.5"
      >
        <h3 className="text-[13px] font-semibold text-[#C9A3F5]">No safe route right now</h3>
        <p className="leading-normal text-[#D9CCF0]">{recommendation.advice}</p>
        <p className="text-xs text-muted">{recommendation.explanation}</p>
      </div>
    );
  }

  return (
    <Panel className="flex flex-col gap-2 px-4 py-3.5">
      <h3 className="text-[13px] font-semibold">Why route {recommendation.letter}</h3>
      <p className="leading-normal text-[#B7C2CE]">{recommendation.explanation}</p>
      {fasterButRiskier(routes, recommendation.routeId).map((line) => (
        <p key={line} className="leading-normal text-[#B7C2CE]">
          {line}
        </p>
      ))}
      <ol className="mt-1 list-decimal pl-[18px] text-xs leading-[1.7] text-muted">
        {CRITERIA.map((c) => (
          <li
            key={c.key}
            className={c.key === recommendation.criterion ? 'font-semibold text-accent' : undefined}
          >
            {c.label}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">Routes with any No Travel miles are never recommended.</p>
    </Panel>
  );
}
