"""FR-011 threshold edges (SC-001): every edge, at the edge, just below and just above."""

import itertools
import math

import pytest

from trips.domain.errors import DomainError
from trips.domain.models import RiskFactor, RiskLevel
from trips.domain.risk.thresholds import LOAD_RULES, THRESHOLDS, level_for

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)
EPS = 1e-4

WIND_CASES = [
    (0.0, L),
    (24.99, L),
    (25 - EPS, L),
    (25.0, M),
    (25 + EPS, M),
    (34.99, M),
    (35.0, H),
    (35 + EPS, H),
    (44.99, H),
    (45.0, S),
    (45 + EPS, S),
    (54.99, S),
    (55.0, N),
    (55 + EPS, N),
    (120.0, N),
]
RAIN_CASES = [
    (0.0, L),
    (0.0999, L),
    (0.10, M),
    (0.10 + EPS, M),
    (0.25 - EPS, M),
    (0.25, H),
    (0.25 + EPS, H),
    (0.50 - EPS, H),
    (0.50, S),
    (0.50 + EPS, S),
    (1.00 - EPS, S),
    (1.00, S),
    (1.0001, N),
    (4.0, N),
]
SNOW_CASES = [
    (0.0, L),
    (0.5 - EPS, L),
    (0.5, M),
    (0.5 + EPS, M),
    (1.0 - EPS, M),
    (1.0, H),
    (1.0 + EPS, H),
    (2.0 - EPS, H),
    (2.0, S),
    (2.0 + EPS, S),
    (3.0 - EPS, S),
    (3.0, S),
    (3.0001, N),
    (10.0, N),
]


@pytest.mark.parametrize(("value", "expected"), WIND_CASES)
def test_wind_edges(value: float, expected: RiskLevel) -> None:
    assert level_for(RiskFactor.WIND, value) is expected


@pytest.mark.parametrize(("value", "expected"), RAIN_CASES)
def test_rain_edges(value: float, expected: RiskLevel) -> None:
    assert level_for(RiskFactor.RAIN, value) is expected


@pytest.mark.parametrize(("value", "expected"), SNOW_CASES)
def test_snow_edges(value: float, expected: RiskLevel) -> None:
    assert level_for(RiskFactor.SNOW, value) is expected


@pytest.mark.parametrize("factor", [RiskFactor.WIND, RiskFactor.RAIN, RiskFactor.SNOW])
def test_every_factor_has_five_contiguous_bands(factor: RiskFactor) -> None:
    bands = THRESHOLDS[factor]
    assert [b.level for b in bands] == list(RiskLevel)
    for lower, upper in itertools.pairwise(bands):
        edge = lower.max_exclusive if lower.max_exclusive is not None else lower.max_inclusive
        start = upper.min if upper.min is not None else upper.min_exclusive
        assert edge == start  # no gap, no overlap


def test_load_is_not_a_threshold_factor() -> None:
    with pytest.raises(DomainError):
        level_for(RiskFactor.LOAD, 1.0)


def test_nan_is_rejected() -> None:
    with pytest.raises(DomainError):
        level_for(RiskFactor.WIND, math.nan)


def test_load_rules_match_fr_012() -> None:
    assert [(r.wind_min, r.wind_max_exclusive, r.load_gt_lb, r.level) for r in LOAD_RULES] == [
        (45, 55, 30_000, N),
        (35, 45, 40_000, S),
    ]
