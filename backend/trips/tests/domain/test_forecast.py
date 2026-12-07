"""FR-010: the forecast hour nearest each ETA, never past the forecast horizon (FR-019, FR-025h)."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.forecast import forecast_window, nearest_hour, sample_at
from trips.domain.models import ForecastSeries, GeoPoint, WeatherSample

T0 = datetime(2026, 12, 8, 12, tzinfo=UTC)


def hours(n: int) -> timedelta:
    return timedelta(hours=n)


def series(first: datetime, count: int) -> ForecastSeries:
    return ForecastSeries(
        point=GeoPoint(40.0, -100.0),
        samples=tuple(
            WeatherSample(
                wind_mph=float(i),
                gust_mph=float(i),
                rain_in_hr=0.0,
                snow_in_hr=0.0,
                valid_hour=first + hours(i),
            )
            for i in range(count)
        ),
    )


@pytest.mark.parametrize(
    ("minutes", "expected_hour"),
    [(0, 12), (29, 12), (30, 13), (59, 13), (-31, 11)],
)
def test_nearest_hour(minutes: int, expected_hour: int) -> None:
    assert nearest_hour(T0 + timedelta(minutes=minutes)) == T0.replace(hour=expected_hour)


def test_nearest_hour_ignores_seconds_below_the_half_hour() -> None:
    assert nearest_hour(T0 + timedelta(minutes=29, seconds=59, microseconds=999)) == T0


def test_sample_at_picks_the_hour_nearest_the_eta() -> None:
    forecast = series(T0, 10)
    sample = sample_at(forecast, T0 + timedelta(hours=3, minutes=40), horizon_end=T0 + hours(48))
    assert sample is not None
    assert sample.valid_hour == T0 + hours(4)


def test_sample_at_is_none_past_the_horizon() -> None:
    forecast = series(T0, 60)
    assert sample_at(forecast, T0 + hours(48), horizon_end=T0 + hours(48)) is not None
    assert (
        sample_at(forecast, T0 + hours(48) + timedelta(seconds=1), horizon_end=T0 + hours(48))
        is None
    )


def test_sample_at_is_none_when_the_hour_is_missing() -> None:
    assert sample_at(series(T0, 2), T0 + hours(5), horizon_end=T0 + hours(48)) is None


def test_forecast_window_covers_every_eta_up_to_the_horizon() -> None:
    etas = [T0 + timedelta(minutes=10), T0 + hours(20), T0 + hours(60)]
    window = forecast_window(etas, horizon_end=T0 + hours(48))
    assert window == (T0, T0 + hours(20))


def test_forecast_window_is_none_when_every_eta_is_past_the_horizon() -> None:
    assert forecast_window([T0 + hours(50)], horizon_end=T0 + hours(48)) is None
    assert forecast_window([], horizon_end=T0 + hours(48)) is None
