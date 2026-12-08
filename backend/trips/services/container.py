"""The use cases the API exposes, bundled so controllers receive them ready-made.

`trips/composition.py` builds this with the real adapters; tests can build it with fakes.
"""

from __future__ import annotations

from dataclasses import dataclass

from trips.services.geocode import GeocodePlaces
from trips.services.get_heatmap import GetHeatmap
from trips.services.plan_trip import GetTrip, PlanTrip
from trips.services.risk_rules_service import RiskRulesService
from trips.services.trip_lifecycle import TripLifecycle
from trips.services.weather_refresh import WeatherRefresh


@dataclass(frozen=True, slots=True)
class Services:
    plan_trip: PlanTrip
    lifecycle: TripLifecycle
    refresh: WeatherRefresh
    get_trip: GetTrip
    get_heatmap: GetHeatmap
    geocode: GeocodePlaces
    risk_rules: RiskRulesService
