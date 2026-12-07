"""Domain threshold table → `RiskRulesDTO`. Called by services only."""

from __future__ import annotations

from collections.abc import Mapping

from trips.domain.models import RiskFactor, RiskLevel
from trips.domain.risk.thresholds import Band, LoadRule
from trips.dtos.risk_rules_dto import LevelDTO, LoadRuleDTO, RiskRulesDTO, ThresholdBandDTO

# Presentation colors for each level (design tokens, contracts/api.md).
LEVEL_COLORS: dict[RiskLevel, str] = {
    RiskLevel.LOW: "#3FA672",
    RiskLevel.MODERATE: "#E3B505",
    RiskLevel.HIGH: "#F07B22",
    RiskLevel.SEVERE: "#D93A3A",
    RiskLevel.NO_TRAVEL: "#A46BE8",
}

_THRESHOLD_KEYS = {
    RiskFactor.WIND: "wind_mph",
    RiskFactor.RAIN: "rain_in_hr",
    RiskFactor.SNOW: "snow_in_hr",
}


def _band(band: Band) -> ThresholdBandDTO:
    return ThresholdBandDTO(
        level=int(band.level),
        min=band.min,
        min_exclusive=band.min_exclusive,
        max_exclusive=band.max_exclusive,
        max_inclusive=band.max_inclusive,
    )


def _load_rule(rule: LoadRule) -> LoadRuleDTO:
    return LoadRuleDTO(
        wind_min=rule.wind_min,
        wind_max_exclusive=rule.wind_max_exclusive,
        load_gt_lb=rule.load_gt_lb,
        level=int(rule.level),
    )


def to_risk_rules_dto(
    thresholds: Mapping[RiskFactor, tuple[Band, ...]],
    load_rules: tuple[LoadRule, ...],
) -> RiskRulesDTO:
    return RiskRulesDTO(
        levels=tuple(
            LevelDTO(level=int(lv), name=lv.label, color=LEVEL_COLORS[lv]) for lv in RiskLevel
        ),
        thresholds={
            _THRESHOLD_KEYS[f]: tuple(_band(b) for b in thresholds[f]) for f in _THRESHOLD_KEYS
        },
        load_rules=tuple(_load_rule(rule) for rule in load_rules),
    )
