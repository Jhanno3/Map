"""WeatherRefresh (T079): the hourly update while Driving (FR-025j, R9)."""

from datetime import timedelta

import pytest

from trips.domain.errors import InvalidTransition
from trips.domain.models import METERS_PER_MILE, RiskLevel, TripStatus, UpdateReason
from trips.tests.factories import DALLAS
from trips.tests.services.lifecycle_kit import Kit, cmd, hours, kit

START = hours(0)


def driving() -> Kit:
    k = kit()
    k.lifecycle.start(k.trip_id, cmd(START, DALLAS.point))
    return k


def test_does_nothing_while_the_last_update_is_under_55_minutes_old() -> None:
    k = driving()
    before = k.trip
    calls = len(k.weather.calls)

    response = k.refresh.execute(k.trip_id, cmd(START + timedelta(minutes=54)))

    assert k.trip == before
    assert len(k.weather.calls) == calls
    assert len(response.weather_updates) == len(before.weather_updates)


def test_a_new_hourly_update_re_evaluates_the_rest_and_moves_the_forecast_limit() -> None:
    k = driving()
    k.lifecycle.observe_position(k.trip_id, cmd(START + timedelta(minutes=50), k.route_point(50)))
    at = START + timedelta(minutes=55)
    k.sky.from_(at, 30.0)  # Moderate from now on
    old_limit = k.trip.weather_updates[-1].horizon_end

    response = k.refresh.execute(k.trip_id, cmd(at))

    trip = k.trip
    update = trip.weather_updates[-1]
    assert update.reason is UpdateReason.HOURLY
    assert update.issued_at == at
    assert update.horizon_end == at + timedelta(hours=48) > old_limit
    route = trip.active_route
    assert route is not None
    ahead = [c for c in route.checkpoints if c.mile * METERS_PER_MILE >= trip.progress_meters]
    assert ahead
    assert all(c.risk and c.risk.level is RiskLevel.MODERATE for c in ahead)
    assert all(c.weather_update_id == update.id for c in ahead)
    assert set(response.changed_checkpoints) == {f"{route.id}:{c.index}" for c in ahead}
    assert trip.status is TripStatus.DRIVING
    assert trip.alternatives_offered == ()  # only a resume offers alternatives
    assert trip.last_observed_at == at
    assert update.id in k.heatmaps.heatmaps


def test_a_second_refresh_right_after_is_a_no_op() -> None:
    k = driving()
    at = START + timedelta(hours=1)
    k.refresh.execute(k.trip_id, cmd(at))
    count = len(k.trip.weather_updates)
    k.refresh.execute(k.trip_id, cmd(at + timedelta(minutes=10)))
    assert len(k.trip.weather_updates) == count


def test_only_a_driving_trip_is_refreshed() -> None:
    k = kit()
    with pytest.raises(InvalidTransition):
        k.refresh.execute(k.trip_id, cmd(START + timedelta(hours=2)))
