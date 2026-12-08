/** TripDTO -> view models for the screens. Pure: no fetching, no rule decisions (Constitution I.a). */
import polyline from '@mapbox/polyline';

import type {
  CheckpointDTO,
  DecidingCriterion,
  RecommendationDTO,
  RiskFactor,
  RiskLevelValue,
  RouteOptionDTO,
  TripDTO,
  TripStatus,
  WeatherDTO,
} from '@/api/types';
import { cumulativeMeters, type LngLat, METERS_PER_MILE, slicePath } from '@/lib/geo';
import { type Knot, knotsFromProfile } from '@/lib/progress';

/** Route identity colors from the design (A, B, C). */
export const ROUTE_COLORS = ['#7CC4E4', '#C7B6F2', '#E8D18A'] as const;

export interface CheckpointView {
  index: number;
  mile: number;
  position: LngLat;
  etaMs: number;
  weather: WeatherDTO | null;
  level: RiskLevelValue | null;
  factors: RiskFactor[];
  reason: string;
}

export interface SegmentView {
  fromMile: number;
  toMile: number;
  level: RiskLevelValue | null;
  path: LngLat[];
}

export interface RouteView {
  id: string;
  letter: string;
  name: string;
  color: string;
  path: LngLat[];
  cumMeters: number[];
  totalMiles: number;
  travelSeconds: number;
  arrivalMs: number;
  severeMiles: number;
  highMiles: number;
  noTravelMiles: number;
  unknownMiles: number;
  averageRisk: number | null;
  eligible: boolean;
  rank: number | null;
  isRecommended: boolean;
  segments: SegmentView[];
  checkpoints: CheckpointView[];
  /** time -> meters along this route (the trip schedule for the scheduled route) */
  knots: Knot[];
}

export interface RecommendationView {
  routeId: string | null;
  letter: string | null;
  criterion: DecidingCriterion | null;
  explanation: string;
  blocked: boolean;
  advice: string | null;
}

export interface TripView {
  id: string;
  status: TripStatus;
  originLabel: string;
  destinationLabel: string;
  origin: LngLat;
  destination: LngLat;
  truckPosition: LngLat;
  progressMiles: number;
  departureMs: number;
  loadLb: number;
  intervalMiles: number;
  routes: RouteView[];
  recommendation: RecommendationView;
  forecastLimitMs: number;
  forecastLimitMile: number;
  latestWeatherUpdateId: string | null;
  /** every weather update, oldest first (FR-023: older heatmaps stay usable) */
  weatherUpdates: { id: string; issuedMs: number }[];
  /** The server's explanation when fewer than 3 routes exist. */
  routeNotice: string | null;
}

const shortLabel = (label: string) => label.split(',')[0] ?? label;

/** "Route A · US-287 direct" -> "US-287 direct" */
const routeName = (label: string) => label.split('·').slice(1).join('·').trim() || label;

function mapCheckpoint(c: CheckpointDTO): CheckpointView {
  return {
    index: c.index,
    mile: c.mile,
    position: [c.lon, c.lat],
    etaMs: Date.parse(c.eta),
    weather: c.weather,
    level: c.level,
    factors: c.factors,
    reason: c.reason,
  };
}

function mapRoute(
  dto: RouteOptionDTO,
  index: number,
  departureMs: number,
  recommendedId: string | null,
  scheduled: { routeId: string; knots: Knot[] },
): RouteView {
  const path = polyline.decode(dto.geometry, 6).map(([lat, lon]) => [lon, lat] as LngLat);
  // Scale the line to the profile's distance so the schedule (time -> meters) ends exactly on it.
  const totalMeters = dto.profile.cum_meters.at(-1) ?? dto.summary.total_miles * METERS_PER_MILE;
  const cumMeters = cumulativeMeters(path, totalMeters);
  const s = dto.summary;
  return {
    id: dto.id,
    letter: String.fromCharCode(65 + index),
    name: routeName(dto.label),
    color: ROUTE_COLORS[index % ROUTE_COLORS.length]!,
    path,
    cumMeters,
    totalMiles: s.total_miles,
    travelSeconds: s.travel_seconds,
    arrivalMs: departureMs + s.travel_seconds * 1000,
    severeMiles: s.severe_miles,
    highMiles: s.high_miles,
    noTravelMiles: s.no_travel_miles,
    unknownMiles: s.unknown_miles,
    averageRisk: s.average_risk,
    eligible: s.eligible,
    rank: s.rank,
    isRecommended: dto.id === recommendedId,
    segments: dto.segments.map((seg) => ({
      fromMile: seg.from_mile,
      toMile: seg.to_mile,
      level: seg.level,
      path: slicePath(
        path,
        cumMeters,
        seg.from_mile * METERS_PER_MILE,
        seg.to_mile * METERS_PER_MILE,
      ),
    })),
    checkpoints: dto.checkpoints.map(mapCheckpoint),
    knots:
      dto.id === scheduled.routeId
        ? scheduled.knots
        : knotsFromProfile(departureMs, dto.profile.cum_seconds, dto.profile.cum_meters),
  };
}

function mapRecommendation(dto: RecommendationDTO, routes: RouteView[]): RecommendationView {
  return {
    routeId: dto.route_id,
    letter: routes.find((r) => r.id === dto.route_id)?.letter ?? null,
    criterion: dto.criterion,
    explanation: dto.explanation,
    blocked: dto.blocked,
    advice: dto.advice,
  };
}

export function mapTrip(dto: TripDTO): TripView {
  const departureMs = Date.parse(dto.departure_at);
  const recommendedId = dto.recommendation.route_id;
  const scheduled = {
    routeId: dto.selected_route_id ?? recommendedId ?? '',
    knots: dto.schedule.knots.map(([t, m]) => ({ t: Date.parse(t), m })),
  };
  const routes = dto.routes.map((r, i) => mapRoute(r, i, departureMs, recommendedId, scheduled));
  const updates = dto.weather_updates;
  return {
    id: dto.id,
    status: dto.status,
    originLabel: shortLabel(dto.origin.label),
    destinationLabel: shortLabel(dto.destination.label),
    origin: [dto.origin.lon, dto.origin.lat],
    destination: [dto.destination.lon, dto.destination.lat],
    truckPosition: [dto.truck_position.lon, dto.truck_position.lat],
    progressMiles: dto.progress_miles,
    departureMs,
    loadLb: dto.load_lb,
    intervalMiles: dto.interval_miles,
    routes,
    recommendation: mapRecommendation(dto.recommendation, routes),
    forecastLimitMs: Date.parse(dto.forecast_limit.at),
    forecastLimitMile: dto.forecast_limit.mile,
    latestWeatherUpdateId: updates.length > 0 ? updates[updates.length - 1]!.id : null,
    weatherUpdates: updates
      .map((u) => ({ id: u.id, issuedMs: Date.parse(u.issued_at) }))
      .sort((a, b) => a.issuedMs - b.issuedMs),
    routeNotice: dto.route_notice ?? null,
  };
}
