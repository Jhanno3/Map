"""FR-017 No Travel block, FR-018 the 4-step order + deciding criterion, FR-020 all blocked."""

from dataclasses import dataclass, replace

import pytest

from trips.domain.errors import DomainError
from trips.domain.models import DecidingCriterion, RouteSummary
from trips.domain.ranking import BLOCKED_ADVICE, recommend


@dataclass(frozen=True)
class Candidate:
    id: str
    label: str
    summary: RouteSummary


BASE = RouteSummary(
    total_miles=600.0,
    travel_seconds=36_000.0,
    severe_miles=0.0,
    high_miles=0.0,
    no_travel_miles=0.0,
    unknown_miles=0.0,
    average_risk=1.5,
    eligible=True,
)


def route(letter: str, **changes: float | bool | None) -> Candidate:
    summary = replace(BASE, **changes)  # type: ignore[arg-type]
    if summary.no_travel_miles > 0:
        summary = replace(summary, eligible=False)
    return Candidate(id=letter.lower(), label=f"Route {letter} · via somewhere", summary=summary)


def test_no_travel_routes_are_never_chosen_even_when_best_otherwise() -> None:
    a = route("A", no_travel_miles=10, average_risk=1.1)
    b = route("B", severe_miles=20)
    c = route("C", severe_miles=40)
    rec = recommend([a, b, c])

    assert rec.route_id == "b"
    assert rec.blocked is False
    assert rec.criterion is DecidingCriterion.SEVERE_MILES
    assert rec.ranking == ("b", "c")
    assert rec.rank_of("a") is None
    assert rec.rank_of("c") == 2
    assert rec.explanation == (
        "Route B has 20 Severe miles vs 40 on Route C. "
        "Route A crosses No Travel miles at this load, so it is not eligible."
    )


def test_all_routes_blocked_recommends_none_and_gives_advice() -> None:
    rec = recommend([route("A", no_travel_miles=5), route("B", no_travel_miles=1)])
    assert rec.route_id is None
    assert rec.criterion is None
    assert rec.blocked is True
    assert rec.advice == BLOCKED_ADVICE
    assert rec.ranking == ()
    assert rec.explanation == "Every route crosses No Travel miles at this load."


def test_the_only_eligible_route_is_chosen() -> None:
    rec = recommend(
        [route("A", no_travel_miles=5), route("B", severe_miles=300), route("C", no_travel_miles=2)]
    )
    assert rec.route_id == "b"
    assert rec.criterion is DecidingCriterion.ONLY_ELIGIBLE
    assert rec.explanation == (
        "Route B is the only route without No Travel miles. "
        "Route A and Route C cross No Travel miles at this load, so they are not eligible."
    )


def test_high_miles_break_a_severe_tie() -> None:
    rec = recommend(
        [route("A", severe_miles=10, high_miles=40), route("B", severe_miles=10, high_miles=0)]
    )
    assert rec.route_id == "b"
    assert rec.criterion is DecidingCriterion.HIGH_MILES
    assert rec.explanation == "Tied on Severe miles; Route B has 0 High miles vs 40 on Route A."


def test_average_risk_breaks_a_severe_and_high_tie() -> None:
    rec = recommend([route("A", average_risk=1.85), route("B", average_risk=1.4)])
    assert rec.route_id == "b"
    assert rec.criterion is DecidingCriterion.AVERAGE_RISK
    assert rec.explanation == (
        "Tied on Severe and High miles; Route B has a lower average risk (1.40 vs 1.85 on Route A)."
    )


def test_travel_time_breaks_a_full_risk_tie() -> None:
    rec = recommend([route("A", travel_seconds=36_300), route("B", travel_seconds=34_200)])
    assert rec.route_id == "b"
    assert rec.criterion is DecidingCriterion.TRAVEL_TIME
    assert (
        rec.explanation == "Tied on risk; Route B is faster (9 h 30 min vs 10 h 05 min on Route A)."
    )


def test_the_order_is_severe_then_high_then_average_then_time() -> None:
    a = route("A", severe_miles=0, high_miles=90, average_risk=2.5, travel_seconds=1)
    b = route("B", severe_miles=5, high_miles=0, average_risk=1.0, travel_seconds=1)
    c = route("C", severe_miles=0, high_miles=90, average_risk=2.4, travel_seconds=99_999)
    assert recommend([a, b, c]).ranking == ("c", "a", "b")


def test_float_noise_does_not_break_a_tie() -> None:
    rec = recommend(
        [
            route("A", severe_miles=10.0000000001, high_miles=5),
            route("B", severe_miles=10, high_miles=0),
        ]
    )
    assert rec.criterion is DecidingCriterion.HIGH_MILES


def test_a_route_without_any_forecast_ranks_after_known_averages() -> None:
    rec = recommend([route("A", average_risk=None), route("B", average_risk=3.9)])
    assert rec.route_id == "b"
    assert rec.criterion is DecidingCriterion.AVERAGE_RISK


def test_no_routes_is_an_error() -> None:
    with pytest.raises(DomainError):
        recommend([])


def test_a_full_tie_keeps_the_input_order() -> None:
    rec = recommend([route("A"), route("B")])
    assert rec.route_id == "a"
    assert rec.criterion is DecidingCriterion.TRAVEL_TIME
    assert rec.explanation == "Tied on risk and travel time; Route A is listed first."
