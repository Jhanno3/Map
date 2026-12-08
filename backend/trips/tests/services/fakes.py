"""In-memory fakes for every service port (Constitution II: use cases are tested without I/O)."""

from __future__ import annotations

import threading
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta

from trips.domain.errors import ProviderError, TripChanged
from trips.domain.heatmap import HeatmapGrid
from trips.domain.models import (
    ForecastSeries,
    GeoPoint,
    Location,
    RouteCandidate,
    Trip,
    WeatherSample,
)
from trips.tests.factories import straight_profile


def candidate(bend: float = 0.0, miles: float = 640.0, via: str = "I-35") -> RouteCandidate:
    """A Dallas → Denver route; `bend` (degrees) moves its middle north (+) or south (-)."""
    return RouteCandidate(geometry="geom", profile=straight_profile(miles, bend=bend), via=via)


@dataclass
class FakeRouting:
    """`main` for a plain request; a via request gets a route bending towards the via point."""

    main: list[RouteCandidate]
    via_routes: Callable[[GeoPoint], list[RouteCandidate]] | None = None
    via_calls: list[GeoPoint] = field(default_factory=list)
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def routes(
        self, origin: GeoPoint, destination: GeoPoint, via: GeoPoint | None = None
    ) -> list[RouteCandidate]:
        if via is None:
            return list(self.main)
        with self._lock:
            self.via_calls.append(via)
        if self.via_routes is not None:
            return self.via_routes(via)
        middle = GeoPoint((origin.lat + destination.lat) / 2, (origin.lon + destination.lon) / 2)
        return [candidate(bend=via.lat - middle.lat, miles=700.0, via="US-287")]


@dataclass
class FakeWeather:
    """Hourly forecasts from a function of (point, hour). Records every requested window."""

    weather_at: Callable[[GeoPoint, datetime], WeatherSample | None]
    calls: list[tuple[int, datetime, datetime]] = field(default_factory=list)
    fail: bool = False
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def hourly(
        self, points: Sequence[GeoPoint], start: datetime, end: datetime
    ) -> list[ForecastSeries]:
        with self._lock:
            self.calls.append((len(points), start, end))
        if self.fail:
            raise ProviderError("weather", "The weather provider could not be reached.")
        series = []
        for point in points:
            samples = []
            hour = start
            while hour <= end:
                sample = self.weather_at(point, hour)
                if sample is not None:
                    samples.append(sample)
                hour += timedelta(hours=1)
            series.append(ForecastSeries(point=point, samples=tuple(samples)))
        return series


def calm(wind_mph: float = 10.0) -> Callable[[GeoPoint, datetime], WeatherSample]:
    def weather(point: GeoPoint, hour: datetime) -> WeatherSample:
        return WeatherSample(
            wind_mph=wind_mph,
            gust_mph=wind_mph * 1.5,
            rain_in_hr=0.0,
            snow_in_hr=0.0,
            valid_hour=hour,
        )

    return weather


@dataclass
class FakeGeocoding:
    places: list[Location]
    queries: list[str] = field(default_factory=list)

    def search(self, query: str, limit: int = 5) -> list[Location]:
        self.queries.append(query)
        return self.places[:limit]


@dataclass
class InMemoryTrips:
    trips: dict[str, Trip] = field(default_factory=dict)

    def save(self, trip: Trip) -> None:
        """Same rule as the Django repository: a stale copy is refused (optimistic concurrency)."""
        stored = self.trips.get(trip.id)
        if stored is not None and stored.revision != trip.revision:
            raise TripChanged("stale")
        self.trips[trip.id] = replace(trip, revision=trip.revision + 1)

    def get(self, trip_id: str) -> Trip | None:
        return self.trips.get(trip_id)


@dataclass
class FixedClock:
    at: datetime

    def now(self) -> datetime:
        return self.at


@dataclass
class InMemoryHeatmaps:
    """Heatmaps by update id; `trips` resolves which updates belong to which trip."""

    trips: InMemoryTrips
    heatmaps: dict[str, HeatmapGrid] = field(default_factory=dict)

    def save(self, heatmap: HeatmapGrid) -> None:
        self.heatmaps[heatmap.weather_update_id] = heatmap

    def get(self, trip_id: str, update_id: str | None = None) -> HeatmapGrid | None:
        trip = self.trips.get(trip_id)
        if trip is None:
            return None
        updates = sorted(trip.weather_updates, key=lambda u: u.issued_at, reverse=True)
        ids = [u.id for u in updates if update_id in (None, u.id)]
        return next((self.heatmaps[i] for i in ids if i in self.heatmaps), None)
