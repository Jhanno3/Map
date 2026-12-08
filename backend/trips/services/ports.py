"""What the use cases need from the outside world (Constitution VI, VIII).

Adapters and repositories implement these Protocols structurally: they never import this module,
so the dependency always points inward. `trips/composition.py` decides which class backs which port.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Protocol

from trips.domain.heatmap import HeatmapGrid
from trips.domain.models import ForecastSeries, GeoPoint, Location, RouteCandidate, Trip


class RoutingProvider(Protocol):
    def routes(
        self, origin: GeoPoint, destination: GeoPoint, via: GeoPoint | None = None
    ) -> list[RouteCandidate]:
        """Driving routes, best first. With `via`, one route through that point (no alternatives).

        Raises `NoRoute` when the places are not connected and `ProviderError` when the call fails.
        """
        ...


class GeocodingProvider(Protocol):
    def search(self, query: str, limit: int = 5) -> list[Location]:
        """US places matching the text, best first (autocomplete). Raises `ProviderError`."""
        ...


class WeatherProvider(Protocol):
    def hourly(
        self, points: Sequence[GeoPoint], start: datetime, end: datetime
    ) -> list[ForecastSeries]:
        """Hourly forecast from `start` to `end` (whole hours, both included), one series per point,
        in the same order as `points`. Raises `ProviderError`.
        """
        ...


class TripRepository(Protocol):
    def save(self, trip: Trip) -> None: ...

    def get(self, trip_id: str) -> Trip | None: ...


class HeatmapRepository(Protocol):
    def save(self, heatmap: HeatmapGrid) -> None:
        """Store the heatmap of a weather update that is already saved with its trip."""
        ...

    def get(self, trip_id: str, update_id: str | None = None) -> HeatmapGrid | None:
        """The heatmap of one of the trip's updates; without `update_id`, the latest update's."""
        ...


class Clock(Protocol):
    def now(self) -> datetime:
        """The current time, timezone-aware UTC."""
        ...
