"""Controllers receive their use cases from `config/urls.py` (see `trips/composition.py`)."""

from django.core.exceptions import ImproperlyConfigured
from rest_framework.views import APIView

from trips.services.container import Services


class ServiceController(APIView):
    services: Services | None = None  # set through `as_view(services=...)`

    @property
    def app(self) -> Services:
        if self.services is None:
            raise ImproperlyConfigured(f"{type(self).__name__} was routed without its services.")
        return self.services
