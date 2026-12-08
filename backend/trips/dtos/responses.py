"""Response contracts (contracts/api.md "Shapes"): JSON-ready values, ISO times, rounded numbers."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class LocationDTO:
    label: str
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class PointDTO:
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class WeatherDTO:
    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True, slots=True)
class LevelsDTO:
    wind: int
    rain: int
    snow: int


@dataclass(frozen=True, slots=True)
class CheckpointDTO:
    index: int
    mile: float
    lat: float
    lon: float
    eta: str
    weather: WeatherDTO | None  # None = no forecast yet
    levels: LevelsDTO | None
    level: int | None
    factors: tuple[str, ...]
    reason: str


@dataclass(frozen=True, slots=True)
class RouteSummaryDTO:
    total_miles: float
    travel_seconds: float
    severe_miles: float
    high_miles: float
    no_travel_miles: float
    unknown_miles: float
    average_risk: float | None
    eligible: bool
    rank: int | None  # 1..n among eligible routes


@dataclass(frozen=True, slots=True)
class SegmentDTO:
    from_mile: float
    to_mile: float
    level: int | None


@dataclass(frozen=True, slots=True)
class ProfileDTO:
    cum_seconds: tuple[float, ...]
    cum_meters: tuple[float, ...]


@dataclass(frozen=True, slots=True)
class RouteOptionDTO:
    id: str
    label: str
    generation: int
    geometry: str
    profile: ProfileDTO
    summary: RouteSummaryDTO
    segments: tuple[SegmentDTO, ...]
    checkpoints: tuple[CheckpointDTO, ...]


@dataclass(frozen=True, slots=True)
class RecommendationDTO:
    route_id: str | None
    criterion: str | None
    explanation: str
    blocked: bool
    advice: str | None


@dataclass(frozen=True, slots=True)
class ScheduleDTO:
    knots: tuple[tuple[str, float], ...]


@dataclass(frozen=True, slots=True)
class PauseDTO:
    started_at: str
    ended_at: str | None
    lat: float
    lon: float
    trigger: str


@dataclass(frozen=True, slots=True)
class WeatherUpdateDTO:
    id: str
    issued_at: str
    horizon_end: str
    reason: str


@dataclass(frozen=True, slots=True)
class ForecastLimitDTO:
    at: str
    mile: float


@dataclass(frozen=True, slots=True)
class TripResponseDTO:
    id: str
    status: str
    clock_mode: str
    origin: LocationDTO
    destination: LocationDTO
    departure_at: str
    load_lb: int
    interval_miles: int
    selected_route_id: str | None
    progress_miles: float
    truck_position: PointDTO
    routes: tuple[RouteOptionDTO, ...]
    alternatives: tuple[RouteOptionDTO, ...]
    recommendation: RecommendationDTO
    schedule: ScheduleDTO
    pauses: tuple[PauseDTO, ...]
    weather_updates: tuple[WeatherUpdateDTO, ...]
    forecast_limit: ForecastLimitDTO
    changed_checkpoints: tuple[str, ...]
    events: tuple[str, ...]
    route_notice: str | None  # why fewer than 3 routes were found, if so

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True, slots=True)
class GeocodeResultsDTO:
    results: tuple[LocationDTO, ...]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True, slots=True)
class HeatmapGridDTO:
    west: float
    south: float
    east: float
    north: float
    rows: int
    cols: int
    cell_deg: float


@dataclass(frozen=True, slots=True)
class HeatmapLayerDTO:
    data: str  # base64 uint8[hours * cells], hour-major
    scale: float
    offset: float


@dataclass(frozen=True, slots=True)
class HeatmapResponseDTO:
    """contracts/api.md HeatmapResponse."""

    weather_update_id: str
    frames_start: str
    hours: int
    grid: HeatmapGridDTO
    mask: str  # base64 bitset of rows * cols bits, least significant bit first
    layers: dict[str, HeatmapLayerDTO]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
