"""The use cases the API exposes, bundled so controllers receive them ready-made.

`trips/composition.py` builds this with the real adapters; tests can build it with fakes.
"""

from __future__ import annotations

from dataclasses import dataclass

from trips.services.geocode import GeocodePlaces
from trips.services.get_heatmap import GetHeatmap
from trips.services.plan_trip import GetTrip, PlanTrip
from trips.services.risk_rules_service import RiskRulesService


@dataclass(frozen=True, slots=True)
class Services:
    plan_trip: PlanTrip
    get_trip: GetTrip
    get_heatmap: GetHeatmap
    geocode: GeocodePlaces
    risk_rules: RiskRulesService
