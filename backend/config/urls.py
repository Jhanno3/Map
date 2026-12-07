from django.urls import include, path

from trips.composition import build_services
from trips.controllers.urls import build_urlpatterns

urlpatterns = [
    path("api/v1/", include(build_urlpatterns(build_services()))),
]
