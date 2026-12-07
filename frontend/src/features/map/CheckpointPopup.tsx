import { Popup } from 'react-map-gl/maplibre';

import type { RiskRulesDTO } from '@/api/types';
import { RiskTag } from '@/components/RiskTag';
import { formatClock, formatMiles } from '@/lib/format';
import { levelColor, levelName } from '@/lib/riskLevels';
import type { CheckpointView } from '@/mappers/tripMapper';

interface CheckpointPopupProps {
  checkpoint: CheckpointView;
  rules: RiskRulesDTO;
  onClose: () => void;
}

export function CheckpointPopup({ checkpoint: c, rules, onClose }: CheckpointPopupProps) {
  return (
    <Popup
      longitude={c.position[0]}
      latitude={c.position[1]}
      anchor="bottom"
      offset={14}
      closeOnClick={false}
      onClose={onClose}
      maxWidth="320px"
    >
      <div className="flex flex-col gap-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-3">
          <b className="font-mono text-[13px]">Mile {formatMiles(c.mile)}</b>
          <span className="text-muted">ETA {formatClock(new Date(c.etaMs))}</span>
        </div>
        {c.weather ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono whitespace-nowrap">
            <dt className="text-muted">Wind</dt>
            <dd>
              {Math.round(c.weather.wind_mph)} mph{' '}
              <span className="text-muted">(gust {Math.round(c.weather.gust_mph)})</span>
            </dd>
            <dt className="text-muted">Rain</dt>
            <dd>{c.weather.rain_in_hr.toFixed(2)} in/hr</dd>
            <dt className="text-muted">Snow</dt>
            <dd>{c.weather.snow_in_hr.toFixed(1)} in/hr</dd>
          </dl>
        ) : (
          <span className="text-muted">No forecast yet for this ETA.</span>
        )}
        <RiskTag name={levelName(rules, c.level)} color={levelColor(rules, c.level)} />
        {c.reason && <span className="text-soft">{c.reason}</span>}
      </div>
    </Popup>
  );
}
