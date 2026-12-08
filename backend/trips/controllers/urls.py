from django.urls import URLPattern, path

from trips.controllers.geocode_controller import GeocodeController
from trips.controllers.health_controller import HealthController
from trips.controllers.risk_rules_controller import RiskRulesController
from trips.controllers.trip_controller import (
    TripCommandController,
    TripDetailController,
    TripHeatmapController,
    TripsController,
)
from trips.services.container import Services


def build_urlpatterns(services: Services) -> list[URLPattern]:
    """The API routes, each controller given the use cases it calls."""
    return [
        path("health", HealthController.as_view(), name="health"),
        path("risk-rules", RiskRulesController.as_view(services=services), name="risk-rules"),
        path("geocode", GeocodeController.as_view(services=services), name="geocode"),
        path("trips", TripsController.as_view(services=services), name="trips"),
        path(
            "trips/<str:trip_id>",
            TripDetailController.as_view(services=services),
            name="trip-detail",
        ),
        path(
            "trips/<str:trip_id>/heatmap",
            TripHeatmapController.as_view(services=services),
            name="trip-heatmap",
        ),
        *(
            path(
                f"trips/<str:trip_id>/{command}",
                TripCommandController.as_view(services=services, command=command),
                name=f"trip-{command}",
            )
            for command in TripCommandController.COMMANDS
        ),
    ]
