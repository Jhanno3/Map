"""Progress after a stop (FR-031), alternatives spliced onto the road driven (FR-032), and the
polyline encoder for those spliced routes."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.adapters.mapbox_routing import decode_polyline6
from trips.domain.errors import DomainError
from trips.domain.geo import nearest_on_line
from trips.domain.models import GeoPoint, Knot, ProgressProfile
from trips.domain.polyline import encode_polyline6
from trips.domain.progress import (
    build_schedule,
    continue_schedule,
    meters_at_time,
    meters_near,
    point_at_meters,
    splice_profile,
)

T0 = datetime(2026, 12, 8, 12, 0, tzinfo=UTC)
# A straight line north: 3 points, 1000 m and 100 s per stretch.
LINE = ProgressProfile(
    cum_seconds=(0.0, 100.0, 200.0),
    cum_meters=(0.0, 1000.0, 2000.0),
    line=(GeoPoint(40.0, -100.0), GeoPoint(40.009, -100.0), GeoPoint(40.018, -100.0)),
)
BRANCH = ProgressProfile(
    cum_seconds=(0.0, 50.0, 150.0),
    cum_meters=(0.0, 400.0, 1400.0),
    line=(GeoPoint(40.0045, -100.0), GeoPoint(40.0045, -99.995), GeoPoint(40.01, -99.99)),
)


def at(seconds: float) -> datetime:
    return T0 + timedelta(seconds=seconds)


# --- snapping a position onto the route ------------------------------------------


def test_nearest_on_line_finds_the_segment_and_distance() -> None:
    i, t, miles = nearest_on_line(LINE.line, GeoPoint(40.0135, -99.99))
    assert i == 1
    assert t == pytest.approx(0.5, abs=0.01)
    assert miles == pytest.approx(0.53, abs=0.02)  # 0.01° of longitude at 40°N


def test_nearest_on_line_needs_a_line() -> None:
    with pytest.raises(ValueError, match="2 points"):
        nearest_on_line([GeoPoint(0, 0)], GeoPoint(0, 0))


def test_meters_near_interpolates_along_the_profile() -> None:
    meters, off = meters_near(LINE, GeoPoint(40.0045, -100.0))
    assert meters == pytest.approx(500, abs=5)
    assert off == pytest.approx(0, abs=0.01)


def test_meters_near_clamps_past_the_ends() -> None:
    assert meters_near(LINE, GeoPoint(39.9, -100.0))[0] == 0
    assert meters_near(LINE, GeoPoint(40.5, -100.0))[0] == 2000


# --- continuing a schedule after a stop ----------------------------------------------


def test_continue_schedule_keeps_history_holds_then_drives_the_rest() -> None:
    planned = build_schedule(LINE, T0, [])
    resumed = continue_schedule(planned, LINE, stopped_at=at(150), meters=1500, resume_at=at(3750))
    assert resumed.knots == (
        Knot(T0, 0.0),
        Knot(at(100), 1000.0),
        Knot(at(150), 1500.0),  # stopped here
        Knot(at(3750), 1500.0),  # held for an hour
        Knot(at(3800), 2000.0),  # the last 500 m take the provider's 50 s
    )
    assert meters_at_time(resumed, at(2000)) == 1500


def test_continue_schedule_without_a_stop_has_no_flat_part() -> None:
    resumed = continue_schedule(build_schedule(LINE, T0, []), LINE, at(150), 1500, at(150))
    assert [k.meters for k in resumed.knots] == [0.0, 1000.0, 1500.0, 2000.0]


def test_continue_schedule_when_the_truck_is_behind_plan() -> None:
    # Planned to be at 1500 m after 150 s, but only made 500 m by then.
    resumed = continue_schedule(build_schedule(LINE, T0, []), LINE, at(150), 500, at(150))
    assert resumed.knots[0] == Knot(T0, 0.0)
    assert resumed.knots[1] == Knot(at(150), 500.0)
    assert resumed.knots[-1] == Knot(at(300), 2000.0)


def test_continue_schedule_refuses_to_resume_before_the_stop() -> None:
    with pytest.raises(DomainError, match="before it stopped"):
        continue_schedule(build_schedule(LINE, T0, []), LINE, at(100), 1000, at(50))


# --- splicing an alternative ----------------------------------------------------------------


def test_splice_keeps_the_road_driven_then_follows_the_branch() -> None:
    spliced = splice_profile(LINE, 500, BRANCH)
    assert spliced.cum_meters == (0.0, 500.0, 900.0, 1900.0)
    assert spliced.cum_seconds == (0.0, 50.0, 100.0, 200.0)
    assert spliced.line[0] == LINE.line[0]
    assert spliced.line[1] == point_at_meters(LINE, 500)
    assert spliced.line[2:] == BRANCH.line[1:]


def test_splice_at_the_start_is_just_the_branch() -> None:
    assert splice_profile(LINE, 0, BRANCH) == BRANCH


def test_splice_on_a_profile_point_does_not_repeat_it() -> None:
    spliced = splice_profile(LINE, 1000, BRANCH)
    assert spliced.cum_meters == (0.0, 1000.0, 1400.0, 2400.0)


# --- polyline -------------------------------------------------------------------------------


def test_polyline6_round_trips_through_the_provider_decoder() -> None:
    points = [GeoPoint(38.5, -120.2), GeoPoint(40.7, -120.95), GeoPoint(43.252, -126.453)]
    decoded = decode_polyline6(encode_polyline6(points))
    assert decoded == [pytest.approx((p.lat, p.lon), abs=1e-6) for p in points]


def test_polyline6_of_nothing_is_empty() -> None:
    assert encode_polyline6([]) == ""
