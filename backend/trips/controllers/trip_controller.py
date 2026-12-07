from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from trips.controllers.base import ServiceController
from trips.controllers.serializers import PlanTripSerializer


class TripsController(ServiceController):
    """`POST /trips`: plan a trip (US1)."""

    def post(self, request: Request) -> Response:
        serializer = PlanTripSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        trip = self.app.plan_trip.execute(serializer.to_request())
        return Response(trip.to_dict(), status=status.HTTP_201_CREATED)


class TripDetailController(ServiceController):
    """`GET /trips/{id}`."""

    def get(self, request: Request, trip_id: str) -> Response:
        return Response(self.app.get_trip.execute(trip_id).to_dict())
