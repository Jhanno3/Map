from django.urls import path

from trips.controllers.health_controller import HealthController
from trips.controllers.risk_rules_controller import RiskRulesController

urlpatterns = [
    path("health", HealthController.as_view(), name="health"),
    path("risk-rules", RiskRulesController.as_view(), name="risk-rules"),
]
