"""Route figures (FR-015 to FR-017, FR-019)."""

from __future__ import annotations

import itertools
from collections.abc import Sequence

from trips.domain.errors import DomainError
from trips.domain.models import Checkpoint, RiskLevel, RouteSummary, Segment


def build_segments(checkpoints: Sequence[Checkpoint]) -> tuple[Segment, ...]:
    """The stretches between consecutive checkpoints, each at the worse of its two ends (FR-015).

    When only one end has a forecast, the stretch takes that end's level, so a known risk
    is never dropped.
    It is unknown only when neither end has a forecast.
    """
    segments = []
    for a, b in itertools.pairwise(checkpoints):
        known = [c.risk.level for c in (a, b) if c.risk is not None]
        segments.append(
            Segment(from_mile=a.mile, to_mile=b.mile, level=max(known) if known else None)
        )
    return tuple(segments)


def summarize(checkpoints: Sequence[Checkpoint], travel_seconds: float) -> RouteSummary:
    """Total, Severe, High, No Travel and unknown miles, and the weighted average risk (FR-016)."""
    if len(checkpoints) < 2:
        raise DomainError("A route needs at least an origin and a destination checkpoint.")
    miles_by_level: dict[RiskLevel | None, float] = {}
    for segment in build_segments(checkpoints):
        miles_by_level[segment.level] = miles_by_level.get(segment.level, 0.0) + segment.miles

    known_miles = sum(miles for level, miles in miles_by_level.items() if level is not None)
    weighted = sum(level * miles for level, miles in miles_by_level.items() if level is not None)
    no_travel = miles_by_level.get(RiskLevel.NO_TRAVEL, 0.0)
    return RouteSummary(
        total_miles=checkpoints[-1].mile - checkpoints[0].mile,
        travel_seconds=travel_seconds,
        severe_miles=miles_by_level.get(RiskLevel.SEVERE, 0.0),
        high_miles=miles_by_level.get(RiskLevel.HIGH, 0.0),
        no_travel_miles=no_travel,
        unknown_miles=miles_by_level.get(None, 0.0),
        average_risk=weighted / known_miles if known_miles > 0 else None,
        eligible=no_travel == 0,
    )
