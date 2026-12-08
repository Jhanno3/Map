"""Auto-pause / auto-resume detection (research.md R8, FR-029, FR-030)."""

from datetime import UTC, datetime, timedelta

from trips.domain.geo import haversine_miles
from trips.domain.models import GeoPoint, StationaryAnchor
from trips.domain.stationary import AutoPause, AutoResume, observe

T0 = datetime(2026, 12, 8, 15, 0, tzinfo=UTC)
STOP = GeoPoint(39.7392, -104.9903)
# ~0.7 mi north (jitter) and ~2 mi north (a real move); 1° of latitude ≈ 69 mi.
NEAR = GeoPoint(39.7392 + 0.7 / 69, -104.9903)
FAR = GeoPoint(39.7392 + 2.0 / 69, -104.9903)


def minutes(m: float) -> datetime:
    return T0 + timedelta(minutes=m)


def test_fixtures_are_where_the_tests_think() -> None:
    assert 0.6 < haversine_miles(STOP, NEAR) < 0.8
    assert 1.9 < haversine_miles(STOP, FAR) < 2.1


def test_first_position_sets_the_anchor() -> None:
    anchor, event = observe(None, STOP, T0)
    assert anchor == StationaryAnchor(STOP, T0)
    assert event is None


def test_59_minutes_still_is_nothing() -> None:
    anchor, event = observe(StationaryAnchor(STOP, T0), STOP, minutes(59))
    assert anchor == StationaryAnchor(STOP, T0)
    assert event is None


def test_exactly_60_minutes_is_not_more_than_60() -> None:
    assert observe(StationaryAnchor(STOP, T0), STOP, minutes(60))[1] is None


def test_61_minutes_within_a_mile_auto_pauses_from_the_anchor_time() -> None:
    anchor, event = observe(StationaryAnchor(STOP, T0), NEAR, minutes(61))
    assert event == AutoPause(started_at=T0, point=STOP)
    assert anchor == StationaryAnchor(STOP, T0)  # the anchor stays: it is the pause point


def test_jitter_under_a_mile_does_not_reset_the_anchor() -> None:
    anchor = StationaryAnchor(STOP, T0)
    for m, point in [(10, NEAR), (20, STOP), (30, NEAR), (40, STOP)]:
        anchor, event = observe(anchor, point, minutes(m))
        assert event is None
        assert anchor == StationaryAnchor(STOP, T0)


def test_moving_more_than_a_mile_moves_the_anchor() -> None:
    anchor, event = observe(StationaryAnchor(STOP, T0), FAR, minutes(90))
    assert anchor == StationaryAnchor(FAR, minutes(90))
    assert event is None  # not auto-paused, so nothing to resume


def test_moving_while_auto_paused_auto_resumes() -> None:
    anchor, event = observe(StationaryAnchor(STOP, T0), FAR, minutes(90), auto_paused=True)
    assert event == AutoResume(at=minutes(90), point=FAR)
    assert anchor == StationaryAnchor(FAR, minutes(90))


def test_staying_while_auto_paused_does_not_pause_again() -> None:
    _, event = observe(StationaryAnchor(STOP, T0), STOP, minutes(180), auto_paused=True)
    assert event is None


def test_just_under_one_mile_counts_as_staying() -> None:
    edge = GeoPoint(STOP.lat + 0.99 / 69.1, STOP.lon)
    assert 0.98 < haversine_miles(STOP, edge) <= 1.0
    anchor, _ = observe(StationaryAnchor(STOP, T0), edge, minutes(5))
    assert anchor.point == STOP
