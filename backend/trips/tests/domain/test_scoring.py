"""FR-015 worse-of-two-ends, FR-016 route figures, FR-017 eligibility, FR-019 unknown miles."""

from datetime import UTC, datetime

import pytest

from trips.domain.errors import DomainError
from trips.domain.models import Checkpoint, GeoPoint, RiskAssessment, RiskLevel, Segment
from trips.domain.scoring import build_segments, summarize

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)
ETA = datetime(2026, 12, 8, 12, tzinfo=UTC)


def cps(*marks: tuple[float, RiskLevel | None]) -> tuple[Checkpoint, ...]:
    def risk(level: RiskLevel | None) -> RiskAssessment | None:
        if level is None:
            return None
        return RiskAssessment(level=level, factors=frozenset(), per_factor={}, reason="")

    return tuple(
        Checkpoint(index=i, mile=mile, point=GeoPoint(40.0, -100.0), eta=ETA, risk=risk(level))
        for i, (mile, level) in enumerate(marks)
    )


def test_a_stretch_takes_the_worse_of_its_two_ends() -> None:
    segments = build_segments(cps((0, L), (10, S), (20, L)))
    assert segments == (Segment(0, 10, S), Segment(10, 20, S))


def test_one_unknown_end_uses_the_known_end_and_two_unknown_ends_are_unknown() -> None:
    segments = build_segments(cps((0, L), (10, None), (20, None), (30, M)))
    assert [s.level for s in segments] == [L, None, M]


def test_summary_counts_high_severe_and_no_travel_miles() -> None:
    summary = summarize(cps((0, L), (10, H), (20, H), (30, N), (40, L)), travel_seconds=2400)
    assert summary.total_miles == 40
    assert summary.travel_seconds == 2400
    assert summary.high_miles == 20  # 0-10 and 10-20
    assert summary.severe_miles == 0
    assert summary.no_travel_miles == 20  # 20-30 and 30-40
    assert summary.unknown_miles == 0
    assert summary.eligible is False


def test_severe_miles() -> None:
    summary = summarize(cps((0, L), (25, S), (50, M), (60, M)), travel_seconds=3600)
    assert summary.severe_miles == 50
    assert summary.high_miles == 0
    assert summary.eligible is True


def test_average_risk_is_weighted_by_distance() -> None:
    summary = summarize(cps((0, L), (10, L), (40, H)), travel_seconds=1)
    assert summary.average_risk == pytest.approx((1 * 10 + 3 * 30) / 40)


def test_unknown_miles_are_reported_but_excluded_from_the_average() -> None:
    summary = summarize(cps((0, L), (10, None), (20, None), (30, M)), travel_seconds=1)
    assert summary.unknown_miles == 10
    assert summary.average_risk == pytest.approx((1 * 10 + 2 * 10) / 20)
    assert summary.eligible is True


def test_a_route_without_any_forecast_has_no_average() -> None:
    summary = summarize(cps((0, None), (50, None)), travel_seconds=1)
    assert summary.unknown_miles == 50
    assert summary.average_risk is None
    assert summary.eligible is True


def test_a_single_checkpoint_is_not_a_route() -> None:
    with pytest.raises(DomainError):
        summarize(cps((0, L)), travel_seconds=0)
