"""Checkpoint risk (FR-011 to FR-014): per-factor levels, load rules, worst factor wins."""

from __future__ import annotations

from trips.domain.models import RiskAssessment, RiskFactor, RiskLevel, WeatherSample
from trips.domain.risk.thresholds import LOAD_RULES, level_for

_ORDER = (RiskFactor.LOAD, RiskFactor.WIND, RiskFactor.RAIN, RiskFactor.SNOW)


def classify(weather: WeatherSample, load_lb: int) -> RiskAssessment:
    """Classify one forecast for a truck carrying `load_lb`.

    Uses the sustained wind only: gusts are information and never change the level (FR-014).
    The load rules can only raise the level, because the final level is the worst of all factors.
    """
    wind = weather.wind_mph
    fired = [rule for rule in LOAD_RULES if rule.applies(wind, load_lb)]
    load_rule = max(fired, key=lambda rule: rule.level, default=None)

    per_factor = {
        RiskFactor.WIND: level_for(RiskFactor.WIND, wind),
        RiskFactor.RAIN: level_for(RiskFactor.RAIN, weather.rain_in_hr),
        RiskFactor.SNOW: level_for(RiskFactor.SNOW, weather.snow_in_hr),
        RiskFactor.LOAD: load_rule.level if load_rule else RiskLevel.LOW,
    }
    level = max(per_factor.values())
    if level is RiskLevel.LOW:
        return RiskAssessment(level=level, factors=frozenset(), per_factor=per_factor, reason="")

    factors = frozenset(f for f, v in per_factor.items() if v is level)
    parts: list[str] = []
    for factor in _ORDER:
        if factor not in factors:
            continue
        if factor is RiskFactor.LOAD and load_rule is not None:
            parts.append(
                f"Wind {wind:.0f} mph with load {load_lb:,} lb > {load_rule.load_gt_lb:,} lb"
            )
        elif factor is RiskFactor.WIND and RiskFactor.LOAD not in factors:
            parts.append(f"Wind {wind:.0f} mph")
        elif factor is RiskFactor.RAIN:
            parts.append(f"Rain {weather.rain_in_hr:.2f} in/hr")
        elif factor is RiskFactor.SNOW:
            parts.append(f"Snow {weather.snow_in_hr:.1f} in/hr")
    reason = f"{' + '.join(parts)} → {level.label}"
    return RiskAssessment(level=level, factors=factors, per_factor=per_factor, reason=reason)
