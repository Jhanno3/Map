from rest_framework.request import Request
from rest_framework.response import Response

from trips.controllers.base import ServiceController
from trips.controllers.serializers import GeocodeQuerySerializer


class GeocodeController(ServiceController):
    """`GET /geocode?q=`: US place autocomplete (FR-001)."""

    def get(self, request: Request) -> Response:
        serializer = GeocodeQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        return Response(self.app.geocode.execute(serializer.validated_data["q"]).to_dict())
