"""The one declarative table of risk thresholds (FR-011) and load rules (FR-012).

Everything else reads these: the classifier, the heatmap's risk layer and `GET /risk-rules`.
There is no second copy of these numbers anywhere (Constitution I.a).
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from trips.domain.errors import DomainError
from trips.domain.models import RiskFactor, RiskLevel


@dataclass(frozen=True, slots=True)
class Band:
    """One level's range. A None bound is open.

    min is ≥, min_exclusive is >, max_exclusive is <, max_inclusive is ≤.
    """

    level: RiskLevel
    min: float | None = None
    min_exclusive: float | None = None
    max_exclusive: float | None = None
    max_inclusive: float | None = None

    def contains(self, value: float) -> bool:
        return (
            (self.min is None or value >= self.min)
            and (self.min_exclusive is None or value > self.min_exclusive)
            and (self.max_exclusive is None or value < self.max_exclusive)
            and (self.max_inclusive is None or value <= self.max_inclusive)
        )


@dataclass(frozen=True, slots=True)
class LoadRule:
    """Wind in [wind_min, wind_max_exclusive) with a load above `load_gt_lb` sets `level`."""

    wind_min: float
    wind_max_exclusive: float
    load_gt_lb: int
    level: RiskLevel

    def applies(self, wind_mph: float, load_lb: int) -> bool:
        return self.wind_min <= wind_mph < self.wind_max_exclusive and load_lb > self.load_gt_lb


_L, _M, _H, _S, _N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)

THRESHOLDS: dict[RiskFactor, tuple[Band, ...]] = {
    RiskFactor.WIND: (  # mph, sustained
        Band(_L, max_exclusive=25),
        Band(_M, min=25, max_exclusive=35),
        Band(_H, min=35, max_exclusive=45),
        Band(_S, min=45, max_exclusive=55),
        Band(_N, min=55),
    ),
    RiskFactor.RAIN: (  # in/hr
        Band(_L, max_exclusive=0.10),
        Band(_M, min=0.10, max_exclusive=0.25),
        Band(_H, min=0.25, max_exclusive=0.50),
        Band(_S, min=0.50, max_inclusive=1.00),
        Band(_N, min_exclusive=1.00),
    ),
    RiskFactor.SNOW: (  # in/hr
        Band(_L, max_exclusive=0.5),
        Band(_M, min=0.5, max_exclusive=1.0),
        Band(_H, min=1.0, max_exclusive=2.0),
        Band(_S, min=2.0, max_inclusive=3.0),
        Band(_N, min_exclusive=3.0),
    ),
}

LOAD_RULES: tuple[LoadRule, ...] = (
    LoadRule(wind_min=45, wind_max_exclusive=55, load_gt_lb=30_000, level=_N),
    LoadRule(wind_min=35, wind_max_exclusive=45, load_gt_lb=40_000, level=_S),
)


def level_for(factor: RiskFactor, value: float) -> RiskLevel:
    """The level of one weather factor's value."""
    bands = THRESHOLDS.get(factor)
    if bands is None:
        raise DomainError(f"{factor.value} has no threshold table.")
    if math.isnan(value):
        raise DomainError(f"{factor.value} value is not a number.")
    for band in bands:
        if band.contains(value):
            return band.level
    # The bands are contiguous, so this only guards against a broken table.
    raise DomainError(f"No {factor.value} band contains {value}.")  # pragma: no cover
