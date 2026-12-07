"""Matching forecasts to checkpoint ETAs (FR-010): the hour nearest each ETA, within the horizon."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timedelta

from trips.domain.models import ForecastSeries, WeatherSample

_HALF_HOUR = timedelta(minutes=30)


def nearest_hour(at: datetime) -> datetime:
    """The whole hour nearest `at`; exactly half past rounds up."""
    return (at + _HALF_HOUR).replace(minute=0, second=0, microsecond=0)


def sample_at(series: ForecastSeries, eta: datetime, horizon_end: datetime) -> WeatherSample | None:
    """The forecast for `eta`; None past the forecast horizon or when the hour is missing."""
    if eta > horizon_end:
        return None
    hour = nearest_hour(eta)
    return next((s for s in series.samples if s.valid_hour == hour), None)


def forecast_window(
    etas: Sequence[datetime], horizon_end: datetime
) -> tuple[datetime, datetime] | None:
    """First and last forecast hour these ETAs need; None when all are past the horizon."""
    covered = [eta for eta in etas if eta <= horizon_end]
    if not covered:
        return None
    return nearest_hour(min(covered)), nearest_hour(max(covered))
