"""Response contract of `GET /risk-rules` (contracts/api.md)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class LevelDTO:
    level: int
    name: str
    color: str

    def to_dict(self) -> dict[str, Any]:
        return {"level": self.level, "name": self.name, "color": self.color}


@dataclass(frozen=True, slots=True)
class ThresholdBandDTO:
    """A missing bound is open, so it is left out of the JSON."""

    level: int
    min: float | None = None
    min_exclusive: float | None = None
    max_exclusive: float | None = None
    max_inclusive: float | None = None

    def to_dict(self) -> dict[str, Any]:
        bounds = {
            "min": self.min,
            "min_exclusive": self.min_exclusive,
            "max_exclusive": self.max_exclusive,
            "max_inclusive": self.max_inclusive,
        }
        return {"level": self.level, **{k: v for k, v in bounds.items() if v is not None}}


@dataclass(frozen=True, slots=True)
class LoadRuleDTO:
    wind_min: float
    wind_max_exclusive: float
    load_gt_lb: int
    level: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "wind_min": self.wind_min,
            "wind_max_exclusive": self.wind_max_exclusive,
            "load_gt_lb": self.load_gt_lb,
            "level": self.level,
        }


@dataclass(frozen=True, slots=True)
class RiskRulesDTO:
    levels: tuple[LevelDTO, ...]
    thresholds: dict[str, tuple[ThresholdBandDTO, ...]]  # keys: wind_mph, rain_in_hr, snow_in_hr
    load_rules: tuple[LoadRuleDTO, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "levels": [level.to_dict() for level in self.levels],
            "thresholds": {
                key: [band.to_dict() for band in bands] for key, bands in self.thresholds.items()
            },
            "load_rules": [rule.to_dict() for rule in self.load_rules],
        }
