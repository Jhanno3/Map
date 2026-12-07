"""Risk rules for the UI legend (T025). The numbers come only from the domain table."""

from __future__ import annotations

from trips.domain.risk.thresholds import LOAD_RULES, THRESHOLDS
from trips.dtos.risk_rules_dto import RiskRulesDTO
from trips.mappers.risk_rules_dto_mapper import to_risk_rules_dto


class RiskRulesService:
    def get_rules(self) -> RiskRulesDTO:
        return to_risk_rules_dto(THRESHOLDS, LOAD_RULES)
