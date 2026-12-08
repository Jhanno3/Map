"""Builds a weather update's heatmap (FR-022): the region of the trip, 49 hourly frames.

The forecast for the region's cell centers is fetched in chunks of locations, all chunks in
parallel, so a ~400-cell heatmap costs about as long as one request.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import timedelta

from trips.domain.errors import ProviderError
from trips.domain.heatmap import HOURS, HeatmapGrid, build_heatmap, frames_start_for
from trips.domain.models import ForecastSeries, GeoPoint, WeatherUpdate
from trips.domain.region import build_region
from trips.services.ports import WeatherProvider

logger = logging.getLogger(__name__)


def heatmap_or_none(job: Future[HeatmapGrid]) -> HeatmapGrid | None:
    """A heatmap is a bonus: a provider failure never fails the plan or update it belongs to."""
    try:
        return job.result()
    except ProviderError as error:
        logger.warning("Weather update saved without a heatmap: %s", error)
        return None


CHUNK_SIZE = 100  # Open-Meteo's locations per request


class HeatmapService:
    def __init__(self, weather: WeatherProvider, chunk_size: int = CHUNK_SIZE) -> None:
        self._weather = weather
        self._chunk_size = chunk_size

    def build(
        self, lines: Sequence[Sequence[GeoPoint]], load_lb: int, update: WeatherUpdate
    ) -> HeatmapGrid:
        """Raises `ProviderError` when the weather provider fails."""
        grid = build_region(lines)
        start = frames_start_for(update.issued_at)
        end = start + timedelta(hours=HOURS - 1)
        points = [grid.center(k) for k in grid.cells]
        chunks = [points[i : i + self._chunk_size] for i in range(0, len(points), self._chunk_size)]

        def fetch(chunk: list[GeoPoint]) -> list[ForecastSeries]:
            return self._weather.hourly(chunk, start, end)

        with ThreadPoolExecutor(max_workers=max(1, len(chunks))) as pool:
            series = [s for part in pool.map(fetch, chunks) for s in part]
        return build_heatmap(update.id, grid, series, start, load_lb)
