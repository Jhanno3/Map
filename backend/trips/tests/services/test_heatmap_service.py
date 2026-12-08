"""T059 · FR-022/FR-024: 49 hourly frames over the region, risk from the domain classifier."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.errors import ProviderError
from trips.domain.heatmap import NO_DATA, VARIABLES, quantize
from trips.domain.models import GeoPoint, RiskLevel, WeatherSample, WeatherUpdate
from trips.domain.region import MAX_CELLS
from trips.domain.risk.classifier import classify
from trips.services.heatmap_service import HeatmapService
from trips.tests.services.fakes import FakeWeather, calm

ISSUED = datetime(2026, 12, 8, 13, 40, tzinfo=UTC)
UPDATE = WeatherUpdate(id="u1", issued_at=ISSUED, horizon_end=ISSUED + timedelta(hours=48))
DALLAS_DENVER = [GeoPoint(32.78, -96.80), GeoPoint(35.22, -101.83), GeoPoint(39.74, -104.99)]
FRAME_0 = datetime(2026, 12, 8, 13, tzinfo=UTC)


def sample(hour: datetime, wind: float, gust: float, rain: float, snow: float) -> WeatherSample:
    return WeatherSample(
        wind_mph=wind, gust_mph=gust, rain_in_hr=rain, snow_in_hr=snow, valid_hour=hour
    )


def test_49_hourly_frames_start_at_the_hour_the_update_was_issued() -> None:
    weather = FakeWeather(calm())
    heatmap = HeatmapService(weather).build([DALLAS_DENVER], 30_000, UPDATE)

    assert heatmap.weather_update_id == "u1"
    assert heatmap.frames_start == FRAME_0
    assert heatmap.hours == 49
    cells = len(heatmap.grid.cells)
    assert 0 < cells <= MAX_CELLS
    for name in VARIABLES:
        assert len(heatmap.layers[name].data) == 49 * cells
    assert {(start, end) for _, start, end in weather.calls} == {
        (FRAME_0, FRAME_0 + timedelta(hours=48))
    }


def test_locations_are_asked_in_chunks_and_kept_in_cell_order() -> None:
    weather = FakeWeather(calm())
    heatmap = HeatmapService(weather, chunk_size=40).build([DALLAS_DENVER], 30_000, UPDATE)
    cells = len(heatmap.grid.cells)
    sizes = sorted((n for n, _, _ in weather.calls), reverse=True)
    assert sum(sizes) == cells
    assert max(sizes) == 40
    assert len(sizes) == -(-cells // 40)


def test_risk_uses_the_domain_classifier_with_the_trips_load() -> None:
    # Wind 40 mph is High alone, Severe with a load over 40,000 lb (FR-012).
    def windy(point: GeoPoint, hour: datetime) -> WeatherSample:
        return sample(hour, 40.0, 50.0, 0.0, 0.0)

    light = HeatmapService(FakeWeather(windy)).build([DALLAS_DENVER], 20_000, UPDATE)
    heavy = HeatmapService(FakeWeather(windy)).build([DALLAS_DENVER], 42_000, UPDATE)
    assert set(light.layers["risk"].data) == {int(RiskLevel.HIGH)}
    assert set(heavy.layers["risk"].data) == {int(RiskLevel.SEVERE)}
    expected = classify(sample(FRAME_0, 40.0, 50.0, 0.0, 0.0), 42_000).level
    assert heavy.layers["risk"].data[0] == int(expected)


def test_values_are_quantized_hour_major_per_cell() -> None:
    def varying(point: GeoPoint, hour: datetime) -> WeatherSample:
        h = (hour - FRAME_0) // timedelta(hours=1)
        return sample(hour, wind=10.0 + h, gust=12.0, rain=0.30, snow=1.24)

    heatmap = HeatmapService(FakeWeather(varying)).build([DALLAS_DENVER], 30_000, UPDATE)
    cells = len(heatmap.grid.cells)
    wind, rain, snow = (heatmap.layers[v] for v in ("wind", "rain", "snow"))
    assert (wind.scale, rain.scale, snow.scale) == (0.5, 0.01, 0.02)
    for h in (0, 1, 48):
        for c in (0, cells - 1):
            assert wind.data[h * cells + c] * wind.scale == 10.0 + h
    assert rain.data[5] * rain.scale == pytest.approx(0.30)
    assert snow.data[5] * snow.scale == pytest.approx(1.24)
    assert heatmap.layers["risk"].data[5] == int(RiskLevel.HIGH)  # rain 0.30 in/hr


def test_hours_without_a_forecast_are_no_data_in_every_layer() -> None:
    gap = FRAME_0 + timedelta(hours=3)

    def with_gap(point: GeoPoint, hour: datetime) -> WeatherSample | None:
        return None if hour == gap else sample(hour, 5.0, 7.0, 0.0, 0.0)

    heatmap = HeatmapService(FakeWeather(with_gap)).build([DALLAS_DENVER], 30_000, UPDATE)
    cells = len(heatmap.grid.cells)
    for name in VARIABLES:
        data = heatmap.layers[name].data
        assert set(data[3 * cells : 4 * cells]) == {NO_DATA}
        assert NO_DATA not in data[: 3 * cells]


def test_quantize_rounds_and_keeps_255_for_no_data() -> None:
    assert quantize(0.304, 0.01) == 30
    assert quantize(1.25, 0.02) == 63  # halves go up, not to even
    assert quantize(-1.0, 0.5) == 0
    assert quantize(500.0, 0.5) == 254


def test_a_weather_failure_is_raised_to_the_caller() -> None:
    weather = FakeWeather(calm(), fail=True)
    with pytest.raises(ProviderError):
        HeatmapService(weather).build([DALLAS_DENVER], 30_000, UPDATE)
