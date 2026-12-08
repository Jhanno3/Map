"""Wiring: which adapter or repository backs which port (plan.md "Dependency rules").

This is the only module that knows the concrete classes. It is imported by `config/urls.py`,
outside the layers, so no controller ever imports an adapter, even indirectly.
"""

from __future__ import annotations

import httpx
from django.conf import settings

from trips.adapters.cache import ProviderCache
from trips.adapters.clock import SystemClock
from trips.adapters.http import HttpClient
from trips.adapters.mapbox_geocoding import MapboxGeocoding
from trips.adapters.mapbox_routing import MapboxRouting
from trips.adapters.open_meteo_weather import OpenMeteoWeather
from trips.repositories.heatmap_repository import DjangoHeatmapRepository
from trips.repositories.trip_repository import DjangoTripRepository
from trips.services.container import Services
from trips.services.geocode import GeocodePlaces
from trips.services.get_heatmap import GetHeatmap
from trips.services.heatmap_service import HeatmapService
from trips.services.plan_trip import GetTrip, PlanTrip
from trips.services.reevaluation import Reevaluator
from trips.services.risk_rules_service import RiskRulesService
from trips.services.route_planner import RoutePlanner
from trips.services.trip_evaluator import TripEvaluator
from trips.services.trip_lifecycle import TripLifecycle
from trips.services.weather_refresh import WeatherRefresh

WEATHER_CACHE_SECONDS = 30 * 60  # data-model.md "Weather cache"
GEOCODE_CACHE_SECONDS = 24 * 60 * 60


def build_services() -> Services:
    client = httpx.Client(headers={"User-Agent": "weather-aware-truck-routing/1.0"})
    token: str = settings.MAPBOX_TOKEN
    trips = DjangoTripRepository()
    heatmaps = DjangoHeatmapRepository()
    routing = MapboxRouting(HttpClient("routing", client), token)
    weather = OpenMeteoWeather(
        HttpClient("weather", client), ProviderCache("wx", WEATHER_CACHE_SECONDS)
    )
    geocoding = MapboxGeocoding(
        HttpClient("geocoding", client), token, ProviderCache("geo", GEOCODE_CACHE_SECONDS)
    )
    planner, evaluator, heatmap = (
        RoutePlanner(routing),
        TripEvaluator(weather),
        HeatmapService(weather),
    )
    clock = SystemClock()
    reevaluator = Reevaluator(planner, evaluator, heatmap)
    return Services(
        plan_trip=PlanTrip(planner, evaluator, heatmap, trips, heatmaps, clock),
        lifecycle=TripLifecycle(reevaluator, trips, heatmaps, clock),
        refresh=WeatherRefresh(reevaluator, trips, heatmaps, clock),
        get_trip=GetTrip(trips),
        get_heatmap=GetHeatmap(heatmaps),
        geocode=GeocodePlaces(geocoding),
        risk_rules=RiskRulesService(),
    )
