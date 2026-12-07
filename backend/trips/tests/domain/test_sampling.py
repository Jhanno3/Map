"""FR-006 interval choice, FR-007 checkpoint placement, FR-008 ETAs from the schedule."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.models import METERS_PER_MILE, GeoPoint, ProgressProfile
from trips.domain.progress import build_schedule
from trips.domain.sampling import build_checkpoints, choose_interval, sample_points

BASE = datetime(2026, 12, 8, 12, tzinfo=UTC)


def straight_profile(miles: float, mph: float = 60.0) -> ProgressProfile:
    """A straight route east along the 40th parallel, driven at a constant speed."""
    return ProgressProfile(
        cum_seconds=(0.0, miles / mph * 3600),
        cum_meters=(0.0, miles * METERS_PER_MILE),
        line=(GeoPoint(40.0, -100.0), GeoPoint(40.0, -100.0 + miles / 53.0)),
    )


@pytest.mark.parametrize(
    ("shortest_miles", "interval"),
    [(0.5, 10), (299.9, 10), (300.0, 25), (650.0, 25), (1000.0, 25), (1000.1, 50), (2800.0, 50)],
)
def test_choose_interval(shortest_miles: float, interval: int) -> None:
    assert choose_interval(shortest_miles) == interval


def test_checkpoints_at_origin_every_interval_and_destination() -> None:
    miles = [mile for mile, _ in sample_points(straight_profile(95.0), 25)]
    assert miles == pytest.approx([0.0, 25.0, 50.0, 75.0, 95.0])


def test_a_route_ending_on_an_interval_mark_has_no_duplicate_destination() -> None:
    miles = [mile for mile, _ in sample_points(straight_profile(100.0), 25)]
    assert miles == pytest.approx([0.0, 25.0, 50.0, 75.0, 100.0])


def test_a_route_shorter_than_the_interval_has_only_origin_and_destination() -> None:
    miles = [mile for mile, _ in sample_points(straight_profile(8.0), 10)]
    assert miles == pytest.approx([0.0, 8.0])


def test_sample_points_lie_on_the_route_line() -> None:
    profile = straight_profile(100.0)
    points = [point for _, point in sample_points(profile, 50)]
    assert points[0] == profile.line[0]
    assert points[-1] == profile.line[-1]
    assert points[1].lon == pytest.approx((profile.line[0].lon + profile.line[-1].lon) / 2)


def test_checkpoint_etas_come_from_the_schedule() -> None:
    profile = straight_profile(95.0, mph=60.0)
    schedule = build_schedule(profile, BASE, [], from_meters=0.0)
    checkpoints = build_checkpoints(profile, 25, schedule)

    assert [c.index for c in checkpoints] == [0, 1, 2, 3, 4]
    assert [c.eta for c in checkpoints] == [
        BASE + timedelta(minutes=m) for m in (0, 25, 50, 75, 95)
    ]
    assert all(c.weather is None and c.risk is None for c in checkpoints)
