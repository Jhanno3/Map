"""Domain models (data-model.md §1): immutable, pure Python, no Django.

All distances inside the domain are meters along a route unless a name says `miles`.
All datetimes are timezone-aware UTC.
"""

from __future__ import annotations

import itertools
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum, IntEnum

from trips.domain.errors import DomainError

METERS_PER_MILE = 1609.344


class RiskLevel(IntEnum):
    LOW = 1
    MODERATE = 2
    HIGH = 3
    SEVERE = 4
    NO_TRAVEL = 5

    @property
    def label(self) -> str:
        return _LEVEL_LABELS[self]


_LEVEL_LABELS = {
    RiskLevel.LOW: "Low",
    RiskLevel.MODERATE: "Moderate",
    RiskLevel.HIGH: "High",
    RiskLevel.SEVERE: "Severe",
    RiskLevel.NO_TRAVEL: "No Travel",
}


class RiskFactor(Enum):
    WIND = "wind"
    RAIN = "rain"
    SNOW = "snow"
    LOAD = "load"


class TripStatus(Enum):
    PLANNED = "planned"
    DRIVING = "driving"
    PAUSED = "paused"
    BLOCKED = "blocked"
    COMPLETED = "completed"


class PauseTrigger(Enum):
    MANUAL = "manual"
    AUTO = "auto"


class ClockMode(Enum):
    LIVE = "live"
    SIMULATED = "simulated"


class UpdateReason(Enum):
    """Why a weather update was made (contracts/api.md `weather_updates[].reason`)."""

    PLAN = "plan"
    START = "start"
    RESUME = "resume"
    HOURLY = "hourly"
    CHECK = "check"


class DecidingCriterion(Enum):
    ONLY_ELIGIBLE = "only_eligible"
    SEVERE_MILES = "severe_miles"
    HIGH_MILES = "high_miles"
    AVERAGE_RISK = "average_risk"
    TRAVEL_TIME = "travel_time"


@dataclass(frozen=True, slots=True)
class GeoPoint:
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class Location:
    label: str
    point: GeoPoint


@dataclass(frozen=True, slots=True)
class WeatherSample:
    """Forecast for one place and hour. `wind_mph` is the sustained speed (FR-014)."""

    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float
    valid_hour: datetime


@dataclass(frozen=True, slots=True)
class ForecastSeries:
    """Hourly forecast for one point, oldest hour first."""

    point: GeoPoint
    samples: tuple[WeatherSample, ...]


@dataclass(frozen=True, slots=True)
class RiskAssessment:
    level: RiskLevel
    factors: frozenset[RiskFactor]  # the factor(s) that set `level`; empty when Low
    per_factor: Mapping[RiskFactor, RiskLevel]
    reason: str  # human text, for example "Wind 38 mph with load 42,000 lb > 40,000 lb → Severe"


@dataclass(frozen=True, slots=True)
class ProgressProfile:
    """The provider's speed profile: matching cumulative seconds, meters and line points."""

    cum_seconds: tuple[float, ...]
    cum_meters: tuple[float, ...]
    line: tuple[GeoPoint, ...]

    def __post_init__(self) -> None:
        n = len(self.cum_meters)
        if n < 2 or len(self.cum_seconds) != n or len(self.line) != n:
            raise DomainError("A profile needs at least 2 points and arrays of the same length.")
        for values in (self.cum_seconds, self.cum_meters):
            if values[0] != 0 or any(b < a for a, b in itertools.pairwise(values)):
                raise DomainError("Profile arrays must start at 0 and never decrease.")

    @property
    def total_meters(self) -> float:
        return self.cum_meters[-1]

    @property
    def total_seconds(self) -> float:
        return self.cum_seconds[-1]

    @property
    def total_miles(self) -> float:
        return self.cum_meters[-1] / METERS_PER_MILE


@dataclass(frozen=True, slots=True)
class Knot:
    at: datetime
    meters: float


@dataclass(frozen=True, slots=True)
class Schedule:
    """Where the truck should be over time. Knots only move forward; flat parts are pauses."""

    knots: tuple[Knot, ...]

    def __post_init__(self) -> None:
        if not self.knots:
            raise DomainError("A schedule needs at least one knot.")
        for a, b in itertools.pairwise(self.knots):
            if b.at < a.at or b.meters < a.meters:
                raise DomainError("Schedule knots must never go back in time or distance.")


@dataclass(frozen=True, slots=True)
class PauseWindow:
    """A pause with a known end, as used to build a schedule."""

    start: datetime
    end: datetime

    def __post_init__(self) -> None:
        if self.end < self.start:
            raise DomainError("A pause cannot end before it starts.")


@dataclass(frozen=True, slots=True)
class Checkpoint:
    """A weather-sampling point (not a stop, FR-009)."""

    index: int
    mile: float
    point: GeoPoint
    eta: datetime
    weather: WeatherSample | None = None  # None = no forecast yet
    risk: RiskAssessment | None = None
    weather_update_id: str | None = None  # the update that produced `weather`


@dataclass(frozen=True, slots=True)
class Segment:
    """The miles between two consecutive checkpoints, at the worse of their levels (FR-015)."""

    from_mile: float
    to_mile: float
    level: RiskLevel | None  # None = no forecast at either end

    @property
    def miles(self) -> float:
        return self.to_mile - self.from_mile


@dataclass(frozen=True, slots=True)
class RouteSummary:
    total_miles: float
    travel_seconds: float
    severe_miles: float
    high_miles: float
    no_travel_miles: float
    unknown_miles: float
    average_risk: float | None  # None when no mile has a forecast
    eligible: bool


@dataclass(frozen=True, slots=True)
class RouteCandidate:
    """A route as the routing provider returns it, before any weather is attached."""

    geometry: str  # polyline6
    profile: ProgressProfile
    via: str = ""  # main roads, for example "I-80, I-76"


@dataclass(frozen=True, slots=True)
class RouteOption:
    id: str
    label: str
    geometry: str  # polyline6
    profile: ProgressProfile
    interval_miles: int
    checkpoints: tuple[Checkpoint, ...]
    segments: tuple[Segment, ...]
    summary: RouteSummary
    generation: int = 0  # 0 = initial plan; n = alternatives offered at the n-th resume


@dataclass(frozen=True, slots=True)
class Recommendation:
    route_id: str | None
    criterion: DecidingCriterion | None
    explanation: str
    blocked: bool
    advice: str | None
    ranking: tuple[str, ...] = ()  # eligible route ids, best first

    def rank_of(self, route_id: str) -> int | None:
        return self.ranking.index(route_id) + 1 if route_id in self.ranking else None


@dataclass(frozen=True, slots=True)
class PauseEvent:
    started_at: datetime
    ended_at: datetime | None  # None = still paused
    point: GeoPoint
    trigger: PauseTrigger


@dataclass(frozen=True, slots=True)
class StationaryAnchor:
    point: GeoPoint
    since: datetime


@dataclass(frozen=True, slots=True)
class WeatherUpdate:
    id: str
    issued_at: datetime
    horizon_end: datetime  # issued_at + 48 h
    reason: UpdateReason = UpdateReason.PLAN


@dataclass(frozen=True, slots=True)
class Trip:
    id: str
    origin: Location
    destination: Location
    departure_at: datetime
    load_lb: int
    clock_mode: ClockMode
    status: TripStatus
    routes: tuple[RouteOption, ...]
    recommendation: Recommendation
    selected_route_id: str | None = None
    schedule: Schedule | None = None
    pauses: tuple[PauseEvent, ...] = ()
    anchor: StationaryAnchor | None = None
    weather_updates: tuple[WeatherUpdate, ...] = ()
    alternatives_offered: tuple[RouteOption, ...] = field(default=())  # best first (FR-032)
    alternatives_ranking: tuple[str, ...] = ()  # eligible alternative ids, best first
    progress_meters: float = 0.0
    route_notice: str | None = None  # why fewer than 3 routes were found, if so
    last_observed_at: datetime | None = None  # trip time only moves forward (R7)
    changed_checkpoints: tuple[str, ...] = ()  # "route_id:index" whose level changed (FR-025j)
    revision: int = 0  # bumped on each save; a stale copy cannot overwrite a newer one

    @property
    def interval_miles(self) -> int:
        return self.routes[0].interval_miles if self.routes else 0

    @property
    def active_route(self) -> RouteOption | None:
        """The selected route, else the recommended one, else the first."""
        wanted = self.selected_route_id or self.recommendation.route_id
        return next(
            (r for r in self.routes if r.id == wanted), self.routes[0] if self.routes else None
        )
