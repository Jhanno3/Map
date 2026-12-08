/** DTOs mirroring SDD/04-plan/contracts/api.md. Snake_case on purpose: these are wire types. */

export type RiskLevelValue = 1 | 2 | 3 | 4 | 5;
export type RiskFactor = 'wind' | 'rain' | 'snow' | 'load';
export type TripStatus = 'planned' | 'driving' | 'paused' | 'blocked' | 'completed';
export type ClockMode = 'live' | 'simulated';
export type DecidingCriterion =
  'only_eligible' | 'severe_miles' | 'high_miles' | 'average_risk' | 'travel_time';
export type HeatVariable = 'risk' | 'wind' | 'rain' | 'snow';
/** What a lifecycle command made happen (contracts/api.md `events`). */
export type TripEvent =
  'auto_paused' | 'auto_resumed' | 'completed' | 'blocked' | 'alternatives_offered';
export type TripCommand =
  'start' | 'positions' | 'pause' | 'resume' | 'check-again' | 'select-route' | 'refresh';

export interface LocationDTO {
  label: string;
  lat: number;
  lon: number;
}

export interface WeatherDTO {
  wind_mph: number;
  gust_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
}

export interface CheckpointDTO {
  index: number;
  mile: number;
  lat: number;
  lon: number;
  eta: string;
  /** null = no forecast yet (ETA beyond the forecast limit) */
  weather: WeatherDTO | null;
  levels: { wind: RiskLevelValue; rain: RiskLevelValue; snow: RiskLevelValue } | null;
  level: RiskLevelValue | null;
  factors: RiskFactor[];
  reason: string;
}

export interface RouteSummaryDTO {
  total_miles: number;
  travel_seconds: number;
  severe_miles: number;
  high_miles: number;
  no_travel_miles: number;
  unknown_miles: number;
  average_risk: number | null;
  eligible: boolean;
  rank: number | null;
}

export interface SegmentDTO {
  from_mile: number;
  to_mile: number;
  level: RiskLevelValue | null;
}

export interface RouteOptionDTO {
  id: string;
  label: string;
  generation: number;
  geometry: string;
  profile: { cum_seconds: number[]; cum_meters: number[] };
  summary: RouteSummaryDTO;
  segments: SegmentDTO[];
  checkpoints: CheckpointDTO[];
}

export interface RecommendationDTO {
  route_id: string | null;
  criterion: DecidingCriterion | null;
  explanation: string;
  blocked: boolean;
  advice: string | null;
}

export interface WeatherUpdateDTO {
  id: string;
  issued_at: string;
  horizon_end: string;
  reason: 'plan' | 'start' | 'resume' | 'hourly' | 'check';
}

export interface PauseDTO {
  started_at: string;
  ended_at: string | null;
  lat: number;
  lon: number;
  trigger: 'manual' | 'auto';
}

export interface TripDTO {
  id: string;
  status: TripStatus;
  clock_mode: ClockMode;
  origin: LocationDTO;
  destination: LocationDTO;
  departure_at: string;
  load_lb: number;
  interval_miles: number;
  selected_route_id: string | null;
  progress_miles: number;
  truck_position: { lat: number; lon: number };
  routes: RouteOptionDTO[];
  alternatives: RouteOptionDTO[];
  recommendation: RecommendationDTO;
  schedule: { knots: [string, number][] };
  pauses: PauseDTO[];
  weather_updates: WeatherUpdateDTO[];
  forecast_limit: { at: string; mile: number };
  changed_checkpoints: string[];
  events: TripEvent[];
  /** Why fewer than 3 routes were found, if so. */
  route_notice?: string | null;
}

/** Body of every lifecycle command; each endpoint needs only some of the optional fields. */
export interface TripCommandBody {
  observed_at: string;
  position?: { lat: number; lon: number };
  route_id?: string;
}

export interface PlanTripRequest {
  origin: LocationDTO;
  destination: LocationDTO;
  departure_at: string;
  load_lb: number;
  clock_mode: ClockMode;
}

export interface HeatmapLayerDTO {
  data: string;
  scale: number;
  offset: number;
}

export interface HeatmapDTO {
  weather_update_id: string;
  frames_start: string;
  hours: number;
  grid: {
    west: number;
    south: number;
    east: number;
    north: number;
    rows: number;
    cols: number;
    cell_deg: number;
  };
  mask: string;
  layers: Record<HeatVariable, HeatmapLayerDTO>;
}

/** One band of a threshold table. Missing bounds are open. */
export interface ThresholdBandDTO {
  level: RiskLevelValue;
  min?: number;
  min_exclusive?: number;
  max_exclusive?: number;
  max_inclusive?: number;
}

export interface RiskRulesDTO {
  levels: { level: RiskLevelValue; name: string; color: string }[];
  thresholds: {
    wind_mph: ThresholdBandDTO[];
    rain_in_hr: ThresholdBandDTO[];
    snow_in_hr: ThresholdBandDTO[];
  };
  load_rules: {
    wind_min: number;
    wind_max_exclusive: number;
    load_gt_lb: number;
    level: RiskLevelValue;
  }[];
}

export interface GeocodeResultDTO {
  results: LocationDTO[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}
