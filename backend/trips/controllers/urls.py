from django.urls import path

from trips.controllers.health_controller import HealthController

urlpatterns = [
    path("health", HealthController.as_view(), name="health"),
]
