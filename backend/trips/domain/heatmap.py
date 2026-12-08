"""Heatmap frames (research.md R6, FR-022 to FR-024): hourly values per region cell, as bytes.

`risk` is the combined level 1 to 5 for the trip's load, from the same classifier as the checkpoints
(Constitution I.a). Wind, rain and snow are quantized to one byte each: `value = byte * scale`.
A byte of 255 means "no data" (the provider had no value for that hour). Bytes are hour-major:
the value of cell `c` (its position in `grid.cells`) at hour `h` is at `h * len(cells) + c`.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from trips.domain.errors import DomainError
from trips.domain.models import ForecastSeries, WeatherSample
from trips.domain.region import RegionGrid
from trips.domain.risk.classifier import classify

HOURS = 49  # hour 0 to hour 48 after the update (FR-022)
NO_DATA = 255
_MAX_VALUE_BYTE = 254
_HOUR = timedelta(hours=1)

# Steps of one byte: wind up to 127 mph, rain up to 2.54 in/hr, snow up to 5.08 in/hr. All are
# beyond the No Travel thresholds, so the top band still shows when a value is clamped.
SCALES: Mapping[str, float] = {"risk": 1.0, "wind": 0.5, "rain": 0.01, "snow": 0.02}
VARIABLES = ("risk", "wind", "rain", "snow")


def quantize(value: float, scale: float) -> int:
    """The byte for a value: the nearest step (halves up), clamped to 0..254 (255 is no data).

    The per-variable views are for reading the weather; the `risk` layer is computed from the
    exact values, so a value within half a step of a threshold never changes the risk shown.
    """
    return max(0, min(_MAX_VALUE_BYTE, math.floor(value / scale + 0.5)))


@dataclass(frozen=True, slots=True)
class HeatmapLayer:
    data: bytes
    scale: float
    offset: float = 0.0


@dataclass(frozen=True, slots=True)
class HeatmapGrid:
    """One weather update's heatmap over the trip's region."""

    weather_update_id: str
    frames_start: datetime  # the hour of frame 0
    hours: int
    grid: RegionGrid
    layers: Mapping[str, HeatmapLayer]

    def __post_init__(self) -> None:
        size = self.hours * len(self.grid.cells)
        if set(self.layers) != set(VARIABLES) or any(
            len(layer.data) != size for layer in self.layers.values()
        ):
            raise DomainError(f"A heatmap needs {VARIABLES} layers of {size} bytes each.")


def frames_start_for(issued_at: datetime) -> datetime:
    """Frame 0 is the hour the update was issued in."""
    return issued_at.replace(minute=0, second=0, microsecond=0)


def _bytes(sample: WeatherSample, load_lb: int) -> tuple[int, int, int, int]:
    return (
        int(classify(sample, load_lb).level),
        quantize(sample.wind_mph, SCALES["wind"]),
        quantize(sample.rain_in_hr, SCALES["rain"]),
        quantize(sample.snow_in_hr, SCALES["snow"]),
    )


def build_heatmap(
    weather_update_id: str,
    grid: RegionGrid,
    series: Sequence[ForecastSeries],
    frames_start: datetime,
    load_lb: int,
    hours: int = HOURS,
) -> HeatmapGrid:
    """The frames for every cell (`series[c]` is the forecast at `grid.cells[c]`'s center)."""
    count = len(grid.cells)
    if len(series) != count:
        raise DomainError("The heatmap needs one forecast series per region cell.")
    data = {name: bytearray([NO_DATA]) * (hours * count) for name in VARIABLES}
    risk, wind, rain, snow = (data[name] for name in VARIABLES)
    wanted = {frames_start + h * _HOUR: h for h in range(hours)}
    memo: dict[tuple[float, float, float, float], tuple[int, int, int, int]] = {}
    for c, forecast in enumerate(series):
        for sample in forecast.samples:
            h = wanted.get(sample.valid_hour)
            if h is None:
                continue
            key = (sample.wind_mph, sample.gust_mph, sample.rain_in_hr, sample.snow_in_hr)
            values = memo.get(key)
            if values is None:
                values = memo[key] = _bytes(sample, load_lb)
            i = h * count + c
            risk[i], wind[i], rain[i], snow[i] = values
    return HeatmapGrid(
        weather_update_id=weather_update_id,
        frames_start=frames_start,
        hours=hours,
        grid=grid,
        layers={name: HeatmapLayer(bytes(data[name]), SCALES[name]) for name in VARIABLES},
    )
