"""FR-012 load rules, FR-013 worst factor, FR-014 sustained wind (SC-001)."""

from datetime import UTC, datetime

import pytest

from trips.domain.models import RiskFactor, RiskLevel, WeatherSample
from trips.domain.risk.classifier import classify

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)
HOUR = datetime(2026, 12, 8, 13, tzinfo=UTC)


def wx(
    wind: float = 0.0, rain: float = 0.0, snow: float = 0.0, gust: float | None = None
) -> WeatherSample:
    return WeatherSample(
        wind_mph=wind,
        gust_mph=wind if gust is None else gust,
        rain_in_hr=rain,
        snow_in_hr=snow,
        valid_hour=HOUR,
    )


@pytest.mark.parametrize(
    ("wind", "load", "expected"),
    [
        # 45 to < 55 mph: Severe on its own, No Travel above 30,000 lb
        (45.0, 30_000, S),
        (45.0, 30_001, N),
        (54.99, 30_000, S),
        (54.99, 30_001, N),
        # 35 to < 45 mph: High on its own, Severe above 40,000 lb
        (35.0, 40_000, H),
        (35.0, 40_001, S),
        (44.99, 40_000, H),
        (44.99, 40_001, S),
        # the 40,000 lb rule does not reach the 45 mph band (that band uses the 30,000 lb rule)
        (44.99, 35_000, H),
        # ≥ 55 mph is No Travel at any load
        (55.0, 1, N),
        (80.0, 80_000, N),
        # below 35 mph the load never matters
        (34.99, 80_000, M),
        (10.0, 80_000, L),
    ],
)
def test_load_rules(wind: float, load: int, expected: RiskLevel) -> None:
    assert classify(wx(wind=wind), load).level is expected


def test_load_rules_never_lower_the_level() -> None:
    # Rain is No Travel; a wind+load rule that only reaches Severe must not pull it down.
    result = classify(wx(wind=40.0, rain=1.5), 45_000)
    assert result.level is N
    assert result.factors == frozenset({RiskFactor.RAIN})
    assert result.per_factor[RiskFactor.LOAD] is S


def test_the_load_factor_is_reported_when_it_sets_the_level() -> None:
    result = classify(wx(wind=38.0), 42_000)
    assert result.level is S
    assert result.factors == frozenset({RiskFactor.LOAD})
    assert result.per_factor == {
        RiskFactor.WIND: H,
        RiskFactor.RAIN: L,
        RiskFactor.SNOW: L,
        RiskFactor.LOAD: S,
    }
    assert result.reason == "Wind 38 mph with load 42,000 lb > 40,000 lb → Severe"


def test_the_worst_factor_wins() -> None:
    result = classify(wx(wind=30.0, rain=0.3, snow=2.5), 10_000)
    assert result.level is S
    assert result.factors == frozenset({RiskFactor.SNOW})
    assert result.reason == "Snow 2.5 in/hr → Severe"


def test_ties_report_every_factor() -> None:
    result = classify(wx(wind=47.0, rain=0.6), 20_000)
    assert result.level is S
    assert result.factors == frozenset({RiskFactor.WIND, RiskFactor.RAIN})
    assert result.reason == "Wind 47 mph + Rain 0.60 in/hr → Severe"


def test_a_load_rule_tied_with_a_weather_factor_reports_both() -> None:
    result = classify(wx(wind=40.0, snow=2.2), 41_000)
    assert result.level is S
    assert result.factors == frozenset({RiskFactor.LOAD, RiskFactor.SNOW})
    assert result.reason == "Wind 40 mph with load 41,000 lb > 40,000 lb + Snow 2.2 in/hr → Severe"


def test_low_has_no_factor_and_no_reason() -> None:
    result = classify(wx(wind=5.0), 80_000)
    assert result.level is L
    assert result.factors == frozenset()
    assert result.reason == ""


def test_gusts_are_ignored() -> None:
    calm_with_huge_gusts = classify(wx(wind=20.0, gust=90.0), 80_000)
    assert calm_with_huge_gusts.level is L
