"""Shared setup for the trip lifecycle and weather refresh tests: plan a simulated Dallas → Denver
trip with fakes, then drive it with weather that can change over time."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from trips.domain.errors import NoRoute
from trips.domain.geo import haversine_miles
from trips.domain.models import (
    METERS_PER_MILE,
    GeoPoint,
    ProgressProfile,
    RouteCandidate,
    Trip,
    WeatherSample,
)
from trips.domain.progress import point_at_meters
from trips.dtos.requests import (
    PlaceRequest,
    PlanTripRequest,
    PositionRequest,
    TripCommandRequest,
)
from trips.services.heatmap_service import HeatmapService
from trips.services.plan_trip import PlanTrip
from trips.services.reevaluation import Reevaluator
from trips.services.route_planner import RoutePlanner
from trips.services.trip_evaluator import TripEvaluator
from trips.services.trip_lifecycle import TripLifecycle
from trips.services.weather_refresh import WeatherRefresh
from trips.tests.factories import DALLAS, DENVER
from trips.tests.services.fakes import (
    FakeRouting,
    FakeWeather,
    FixedClock,
    InMemoryHeatmaps,
    InMemoryTrips,
    candidate,
)

NOW = datetime(2026, 12, 8, 12, 0, tzinfo=UTC)
DEPARTURE = datetime(2026, 12, 8, 13, 0, tzinfo=UTC)
LOAD_LB = 42_000


def branch(origin: GeoPoint, bend: float) -> RouteCandidate:
    """A route from anywhere to Denver; `bend` moves its middle north (+) or south (-)."""
    end = DENVER.point
    middle = GeoPoint((origin.lat + end.lat) / 2 + bend, (origin.lon + end.lon) / 2)
    miles = 1.1 * (haversine_miles(origin, middle) + haversine_miles(middle, end))
    meters, seconds = miles * METERS_PER_MILE, miles / 60 * 3600
    profile = ProgressProfile(
        cum_seconds=(0.0, seconds / 2, seconds),
        cum_meters=(0.0, meters / 2, meters),
        line=(origin, middle, end),
    )
    return RouteCandidate(geometry="branch", profile=profile, via=f"bend {bend:+.1f}")


@dataclass
class BranchRouting(FakeRouting):
    """The 3 usual routes from Dallas; from anywhere else, 3 branches to Denver."""

    from_elsewhere: list[GeoPoint] = field(default_factory=list)
    stranded: bool = False  # no road from anywhere but Dallas

    def routes(
        self, origin: GeoPoint, destination: GeoPoint, via: GeoPoint | None = None
    ) -> list[RouteCandidate]:
        if origin == DALLAS.point:
            return super().routes(origin, destination, via)
        self.from_elsewhere.append(origin)
        if self.stranded:
            raise NoRoute("No drivable route from here.")
        return [branch(origin, bend) for bend in (0.0, 1.5, -1.5)]


@dataclass
class Sky:
    """Weather that the test changes over time: wind in mph, from a given hour on."""

    changes: list[tuple[datetime, float]] = field(default_factory=list)
    base_mph: float = 10.0

    def wind_at(self, hour: datetime) -> float:
        wind = self.base_mph
        for since, mph in sorted(self.changes):
            if hour >= since:
                wind = mph
        return wind

    def __call__(self, point: GeoPoint, hour: datetime) -> WeatherSample:
        wind = self.wind_at(hour)
        return WeatherSample(wind, wind * 1.3, 0.0, 0.0, hour)

    def from_(self, at: datetime, mph: float) -> None:
        self.changes.append((at, mph))


@dataclass
class Kit:
    trips: InMemoryTrips
    heatmaps: InMemoryHeatmaps
    routing: BranchRouting
    sky: Sky
    weather: FakeWeather
    lifecycle: TripLifecycle
    refresh: WeatherRefresh
    trip_id: str

    @property
    def trip(self) -> Trip:
        trip = self.trips.get(self.trip_id)
        assert trip is not None
        return trip

    def route_point(self, miles: float) -> GeoPoint:
        active = self.trip.active_route
        assert active is not None
        return point_at_meters(active.profile, miles * METERS_PER_MILE)


def kit(clock_mode: str = "simulated", now: datetime = NOW) -> Kit:
    trips = InMemoryTrips()
    heatmaps = InMemoryHeatmaps(trips)
    routing = BranchRouting(main=[candidate(0.0), candidate(1.5), candidate(-1.5)])
    sky = Sky()
    weather = FakeWeather(sky)
    planner, evaluator = RoutePlanner(routing), TripEvaluator(weather)
    heatmap = HeatmapService(FakeWeather(sky))
    clock = FixedClock(now)
    planned = PlanTrip(planner, evaluator, heatmap, trips, heatmaps, clock).execute(
        PlanTripRequest(
            origin=PlaceRequest(DALLAS.label, DALLAS.point.lat, DALLAS.point.lon),
            destination=PlaceRequest(DENVER.label, DENVER.point.lat, DENVER.point.lon),
            departure_at=DEPARTURE,
            load_lb=LOAD_LB,
            clock_mode=clock_mode,
        )
    )
    reevaluator = Reevaluator(planner, evaluator, heatmap)
    return Kit(
        trips=trips,
        heatmaps=heatmaps,
        routing=routing,
        sky=sky,
        weather=weather,
        lifecycle=TripLifecycle(reevaluator, trips, heatmaps, clock),
        refresh=WeatherRefresh(reevaluator, trips, heatmaps, clock),
        trip_id=planned.id,
    )


def cmd(
    at: datetime, point: GeoPoint | None = None, route_id: str | None = None
) -> TripCommandRequest:
    return TripCommandRequest(
        observed_at=at,
        position=PositionRequest(point.lat, point.lon) if point else None,
        route_id=route_id,
    )


def hours(h: float, base: datetime = DEPARTURE) -> datetime:
    return base + timedelta(hours=h)
