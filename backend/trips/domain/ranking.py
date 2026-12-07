"""The recommendation (FR-017, FR-018, FR-020): No Travel block, then the 4-step order."""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Protocol

from trips.domain.errors import DomainError
from trips.domain.models import DecidingCriterion, Recommendation, RouteSummary

BLOCKED_ADVICE = (
    "Do not travel. Find a safe place to stay (hotel or truck stop) until the weather improves."
)

_PLACES = 6  # ignore float noise below a millionth when comparing figures


class Rankable(Protocol):
    @property
    def id(self) -> str: ...

    @property
    def label(self) -> str: ...

    @property
    def summary(self) -> RouteSummary: ...


def _key(route: Rankable) -> tuple[float, float, float, float]:
    s = route.summary
    average = math.inf if s.average_risk is None else round(s.average_risk, _PLACES)
    return (
        round(s.severe_miles, _PLACES),
        round(s.high_miles, _PLACES),
        average,
        round(s.travel_seconds, _PLACES),
    )


def _name(route: Rankable) -> str:
    return route.label.split(" · ")[0]


def _duration(seconds: float) -> str:
    minutes = round(seconds / 60)
    return f"{minutes // 60} h {minutes % 60:02d} min"


def _average(value: float | None) -> str:
    return "no forecast" if value is None else f"{value:.2f}"


def _why(best: Rankable, runner_up: Rankable) -> tuple[DecidingCriterion, str]:
    b, r = best.summary, runner_up.summary
    bk, rk = _key(best), _key(runner_up)
    winner, other = _name(best), _name(runner_up)
    if bk[0] != rk[0]:
        return (
            DecidingCriterion.SEVERE_MILES,
            f"{winner} has {b.severe_miles:.0f} Severe miles vs {r.severe_miles:.0f} on {other}.",
        )
    if bk[1] != rk[1]:
        return (
            DecidingCriterion.HIGH_MILES,
            f"Tied on Severe miles; {winner} has {b.high_miles:.0f} High miles "
            f"vs {r.high_miles:.0f} on {other}.",
        )
    if bk[2] != rk[2]:
        return (
            DecidingCriterion.AVERAGE_RISK,
            f"Tied on Severe and High miles; {winner} has a lower average risk "
            f"({_average(b.average_risk)} vs {_average(r.average_risk)} on {other}).",
        )
    if bk[3] != rk[3]:
        return (
            DecidingCriterion.TRAVEL_TIME,
            f"Tied on risk; {winner} is faster "
            f"({_duration(b.travel_seconds)} vs {_duration(r.travel_seconds)} on {other}).",
        )
    return DecidingCriterion.TRAVEL_TIME, f"Tied on risk and travel time; {winner} is listed first."


def _blocked_note(blocked: Sequence[Rankable]) -> str:
    if not blocked:
        return ""
    names = " and ".join(_name(r) for r in blocked)
    if len(blocked) == 1:
        return f" {names} crosses No Travel miles at this load, so it is not eligible."
    return f" {names} cross No Travel miles at this load, so they are not eligible."


def recommend(routes: Sequence[Rankable]) -> Recommendation:
    """Pick the route to recommend. A route with any No Travel mile is never chosen (FR-017)."""
    if not routes:
        raise DomainError("There are no routes to rank.")
    # sorted() is stable, so full ties keep the input order.
    eligible = sorted((r for r in routes if r.summary.eligible), key=_key)
    blocked = [r for r in routes if not r.summary.eligible]
    if not eligible:
        return Recommendation(
            route_id=None,
            criterion=None,
            explanation="Every route crosses No Travel miles at this load.",
            blocked=True,
            advice=BLOCKED_ADVICE,
        )

    best = eligible[0]
    if len(eligible) == 1:
        criterion = DecidingCriterion.ONLY_ELIGIBLE
        explanation = f"{_name(best)} is the only route without No Travel miles."
    else:
        criterion, explanation = _why(best, eligible[1])
    return Recommendation(
        route_id=best.id,
        criterion=criterion,
        explanation=explanation + _blocked_note(blocked),
        blocked=False,
        advice=None,
        ranking=tuple(r.id for r in eligible),
    )
