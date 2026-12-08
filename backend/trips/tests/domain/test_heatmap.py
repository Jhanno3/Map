"""research.md R6: heatmap frames as bytes, guarded against mismatched inputs."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.errors import DomainError
from trips.domain.heatmap import NO_DATA, HeatmapGrid, HeatmapLayer, build_heatmap
from trips.domain.models import ForecastSeries, GeoPoint, WeatherSample
from trips.domain.region import RegionGrid

START = datetime(2026, 12, 8, 13, tzinfo=UTC)
GRID = RegionGrid(west=-100.0, south=30.0, cell_deg=0.5, rows=2, cols=2, cells=(0, 3))


def series(*hours: int) -> ForecastSeries:
    return ForecastSeries(
        point=GeoPoint(30.25, -99.75),
        samples=tuple(
            WeatherSample(10.0, 15.0, 0.0, 0.0, START + timedelta(hours=h)) for h in hours
        ),
    )


def test_samples_outside_the_frames_are_ignored() -> None:
    heatmap = build_heatmap("u", GRID, [series(-1, 0, 2, 3), series(1)], START, 30_000, hours=3)
    # hour-major: [h0c0, h0c1, h1c0, h1c1, h2c0, h2c1]; hour -1 and hour 3 are outside
    assert list(heatmap.layers["risk"].data) == [1, NO_DATA, NO_DATA, 1, 1, NO_DATA]


def test_one_series_is_needed_per_cell() -> None:
    with pytest.raises(DomainError):
        build_heatmap("u", GRID, [series(0)], START, 30_000, hours=3)


def test_every_layer_must_have_hours_times_cells_bytes() -> None:
    good = HeatmapLayer(bytes(6), 1.0)
    layers = {"risk": good, "wind": good, "rain": good, "snow": HeatmapLayer(bytes(5), 0.02)}
    with pytest.raises(DomainError):
        HeatmapGrid("u", START, 3, GRID, layers)
    with pytest.raises(DomainError):
        HeatmapGrid("u", START, 3, GRID, {"risk": good})
