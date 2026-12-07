"""Invariants the domain models enforce on construction."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.errors import DomainError
from trips.domain.models import GeoPoint, Knot, PauseWindow, ProgressProfile, RiskLevel, Schedule

T0 = datetime(2026, 12, 8, 12, tzinfo=UTC)
A, B = GeoPoint(40.0, -100.0), GeoPoint(40.0, -99.0)


@pytest.mark.parametrize(
    ("seconds", "meters", "line"),
    [
        ((0.0,), (0.0,), (A,)),  # fewer than 2 points
        ((0.0, 10.0), (0.0, 5.0, 9.0), (A, B)),  # lengths differ
        ((0.0, 10.0), (0.0, 5.0), (A,)),  # line length differs
        ((1.0, 10.0), (0.0, 5.0), (A, B)),  # does not start at 0
        ((0.0, 10.0), (0.0, -5.0), (A, B)),  # goes backwards
    ],
)
def test_a_malformed_profile_is_rejected(
    seconds: tuple[float, ...], meters: tuple[float, ...], line: tuple[GeoPoint, ...]
) -> None:
    with pytest.raises(DomainError):
        ProgressProfile(cum_seconds=seconds, cum_meters=meters, line=line)


def test_a_profile_reports_its_totals() -> None:
    profile = ProgressProfile(cum_seconds=(0.0, 60.0), cum_meters=(0.0, 1609.344), line=(A, B))
    assert profile.total_seconds == 60.0
    assert profile.total_meters == 1609.344
    assert profile.total_miles == pytest.approx(1.0)


def test_an_empty_schedule_is_rejected() -> None:
    with pytest.raises(DomainError):
        Schedule(())


@pytest.mark.parametrize(
    "second",
    [Knot(T0 - timedelta(seconds=1), 10.0), Knot(T0 + timedelta(seconds=1), 5.0)],
    ids=["back in time", "back in distance"],
)
def test_a_schedule_never_goes_backwards(second: Knot) -> None:
    with pytest.raises(DomainError):
        Schedule((Knot(T0, 10.0), second))


def test_a_pause_cannot_end_before_it_starts() -> None:
    with pytest.raises(DomainError):
        PauseWindow(start=T0, end=T0 - timedelta(minutes=1))


def test_risk_levels_have_the_brief_names_and_scores() -> None:
    assert [(int(level), level.label) for level in RiskLevel] == [
        (1, "Low"),
        (2, "Moderate"),
        (3, "High"),
        (4, "Severe"),
        (5, "No Travel"),
    ]
