import { useEffect, useMemo, useState } from 'react';
import { LEVELS } from '../lib/risk';
import { mockPlan, mockHeatmap, pointAt, FORECAST_START } from '../lib/mockApi';
import MapPlaceholder from './MapPlaceholder';
import './RoutePlanner.css';

const ROUTE_COLORS = { A: '#7CC4E4', B: '#C7B6F2', C: '#E8D18A' };
const DEPARTURES = [{ h: 0, label: 'Tue 06:00' }, { h: 6, label: 'Tue 12:00' }, { h: 12, label: 'Tue 18:00' }, { h: 24, label: 'Wed 06:00' }];
const MI_PER_UNIT = 7.2;

const n0 = (v) => Math.round(v);
const dur = (h) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;
const clock = (date) => date.toLocaleString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const atHour = (h) => new Date(FORECAST_START.getTime() + h * 3600e3);

export default function RoutePlanner() {
  const [loadLb, setLoadLb] = useState(42000);
  const [departureH, setDepartureH] = useState(0);
  const [intervalMiles, setIntervalMiles] = useState(25);
  const [hour, setHour] = useState(8);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedCp, setSelectedCp] = useState(null);
  const [showHeat, setShowHeat] = useState(true);
  const [playing, setPlaying] = useState(false);

  // TODO: replace with POST /api/plan (debounce loadLb changes).
  const plan = useMemo(() => mockPlan({ loadLb, departureOffsetH: departureH, intervalMiles }), [loadLb, departureH, intervalMiles]);
  // TODO: replace with cached forecast grid from the backend.
  const heatCells = useMemo(() => (showHeat ? mockHeatmap(hour, loadLb) : []), [hour, loadLb, showHeat]);

  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => setHour((h) => (h >= 48 ? 0 : h + 0.5)), 140);
    return () => clearInterval(id);
  }, [playing]);

  const activeId = selectedId || plan.recommendedId;
  const sel = plan.routes.find((r) => r.id === activeId);
  const hourLabel = `+${hour}h · ${clock(atHour(hour))}`;

  const truckMiles = (hour - departureH) * sel.mph;
  const truck = truckMiles >= 0 && truckMiles <= sel.miles
    ? (() => { const [x, y] = pointAt(sel.pts, truckMiles / MI_PER_UNIT); return { x, y, mile: n0(truckMiles) }; })()
    : null;

  const resetCp = (fn) => (v) => { fn(v); setSelectedCp(null); };

  return (
    <div className="rp">
      <header className="rp__header">
        <div className="rp__title">
          <span className="rp__eyebrow">Weather-aware truck routing</span>
          <h1>Route planner</h1>
        </div>
        <form className="rp__form" onSubmit={(e) => e.preventDefault()}>
          <label className="field">Origin<input type="text" defaultValue="Dallas, TX" /></label>
          <label className="field">Destination<input type="text" defaultValue="Denver, CO" /></label>
          <label className="field">Departure
            <select value={departureH} onChange={(e) => resetCp(setDepartureH)(+e.target.value)}>
              {DEPARTURES.map((d) => <option key={d.h} value={d.h}>{d.label}</option>)}
            </select>
          </label>
          <label className="field field--range">
            <span className="field__row">Load weight <b className="mono">{loadLb.toLocaleString('en-US')} lb</b></span>
            <input type="range" min="5000" max="80000" step="1000" value={loadLb} onChange={(e) => setLoadLb(+e.target.value)} />
          </label>
          <span className="rp__badge">Sample data</span>
        </form>
      </header>

      <main className="rp__main">
        <section className="rp__routes" aria-label="Route options">
          <div className="rp__routes-head"><h2>3 route options</h2><span className="muted">ranked by rules</span></div>

          {plan.routes.map((r) => {
            const on = r.id === activeId, best = r.rank === 1;
            return (
              <button key={r.id} type="button" className={`card${on ? ' card--on' : ''}`} onClick={() => { setSelectedId(r.id); setSelectedCp(null); }}>
                <span className="card__top">
                  <span className="card__id" style={{ background: ROUTE_COLORS[r.id] }}>{r.id}</span>
                  <span className="card__name">
                    <strong>{r.name}</strong>
                    <span className="muted small">{n0(r.miles)} mi · {dur(r.hours)} · arrives {clock(atHour(departureH + r.hours))}</span>
                  </span>
                  {best ? <span className="card__best">RECOMMENDED</span> : <span className="mono muted">#{r.rank}</span>}
                </span>
                <span className="card__strip" aria-hidden="true">
                  {r.checkpoints.map((c, i) => <span key={i} style={{ flex: `${c.segmentMiles} 1 0`, background: LEVELS[c.level].color }} />)}
                </span>
                <span className="card__stats">
                  <Stat label="Severe mi" value={n0(r.milesByLevel[3])} warn={r.milesByLevel[3] > 0} color="#F08A8A" />
                  <Stat label="High mi" value={n0(r.milesByLevel[2])} />
                  <Stat label="Avg risk" value={r.avgRisk.toFixed(2)} />
                  <Stat label="No travel" value={n0(r.milesByLevel[4])} warn={r.milesByLevel[4] > 0} color="#C9A3F5" />
                </span>
              </button>
            );
          })}

          <div className="panel why">
            <h3>Why route {plan.recommendedId}</h3>
            <p>{plan.reason}</p>
            <ol><li>Fewest Severe miles</li><li>Fewest High miles</li><li>Lowest average risk</li><li>Shortest travel time</li></ol>
            <p className="muted small">Routes with any No Travel miles are ranked last.</p>
          </div>
        </section>

        <section className="rp__mapcol" aria-label="Map">
          <div className="rp__toolbar">
            <div className="seg" role="group" aria-label="Checkpoint interval">
              <span className="muted small">Sample every</span>
              {[10, 25, 50].map((v) => (
                <button key={v} type="button" aria-pressed={intervalMiles === v} className={intervalMiles === v ? 'on' : ''}
                  onClick={() => resetCp(setIntervalMiles)(v)}>{v} mi</button>
              ))}
            </div>
            <div className="legend">
              {LEVELS.map((l) => <span key={l.name}><i style={{ background: l.color }} />{l.name}</span>)}
              <button type="button" className={`toggle${showHeat ? ' on' : ''}`} aria-pressed={showHeat} onClick={() => setShowHeat((v) => !v)}>
                Heatmap {showHeat ? 'on' : 'off'}
              </button>
            </div>
          </div>

          <MapPlaceholder routes={plan.routes} selectedId={activeId} selectedCp={selectedCp} onSelectCp={setSelectedCp}
            heatCells={heatCells} showHeat={showHeat} truck={truck} hourLabel={hourLabel} compactDots={intervalMiles === 10} />

          <div className="panel timeline">
            <button type="button" className="play" aria-label={playing ? 'Pause forecast' : 'Play forecast'} onClick={() => setPlaying((p) => !p)}>
              {playing
                ? <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" fill="currentColor" /><rect x="9.5" y="2" width="3.5" height="12" fill="currentColor" /></svg>
                : <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z" fill="currentColor" /></svg>}
            </button>
            <label className="timeline__slider">
              <span className="field__row">Forecast hour <b className="mono">{hourLabel}</b></span>
              <input type="range" min="0" max="48" step="0.5" value={hour} onChange={(e) => setHour(+e.target.value)} />
              <span className="timeline__ticks mono" aria-hidden="true"><span>0h</span><span>12h</span><span>24h</span><span>36h</span><span>48h</span></span>
            </label>
          </div>

          <div className="panel table">
            <div className="table__head">
              <h3>Checkpoints · Route {sel.id} ({sel.checkpoints.length})</h3>
              <span className="muted small">{n0(sel.miles)} mi · {dur(sel.hours)} · Severe {n0(sel.milesByLevel[3])} mi · High {n0(sel.milesByLevel[2])} mi</span>
            </div>
            <div className="table__scroll">
              <table>
                <thead><tr><th>Mile</th><th>ETA</th><th>Wind mph</th><th>Rain in/hr</th><th>Snow in/hr</th><th>Risk</th><th>Load rule</th></tr></thead>
                <tbody>
                  {sel.checkpoints.map((c, i) => (
                    <tr key={i} className={selectedCp === i ? 'on' : ''} onClick={() => setSelectedCp(i)}>
                      <td>{n0(c.mile)}</td><td>{clock(new Date(c.eta))}</td><td>{n0(c.wind)}</td><td>{c.rain.toFixed(2)}</td><td>{c.snow.toFixed(1)}</td>
                      <td><span className="risk"><i style={{ background: LEVELS[c.level].color }} />{LEVELS[c.level].name}</span></td>
                      <td className="muted sans">{c.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function Stat({ label, value, warn, color }) {
  return (
    <span className="stat">
      <span className="muted tiny">{label}</span>
      <b className="mono" style={warn ? { color } : undefined}>{value}</b>
    </span>
  );
}
