from typing import ClassVar

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from trips.controllers.base import ServiceController
from trips.controllers.serializers import PlanTripSerializer, TripCommandSerializer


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


class TripHeatmapController(ServiceController):
    """`GET /trips/{id}/heatmap?update=`: one weather update's heatmap (latest without `update`)."""

    def get(self, request: Request, trip_id: str) -> Response:
        update_id = request.query_params.get("update") or None
        return Response(self.app.get_heatmap.execute(trip_id, update_id).to_dict())


class TripCommandController(ServiceController):
    """`POST /trips/{id}/<command>`: the lifecycle commands (US4, contracts/api.md)."""

    command: str = ""  # set through `as_view(command=...)`

    _NEEDS: ClassVar[dict[str, tuple[str, ...]]] = {
        "start": (),
        "positions": ("position",),
        "pause": (),
        "resume": (),
        "check-again": (),
        "select-route": ("route_id",),
        "refresh": (),
    }
    COMMANDS: ClassVar[tuple[str, ...]] = tuple(_NEEDS)

    def post(self, request: Request, trip_id: str) -> Response:
        serializer = TripCommandSerializer(
            data=request.data, context={"needs": self._NEEDS[self.command]}
        )
        serializer.is_valid(raise_exception=True)
        body = serializer.to_request()
        lifecycle = self.app.lifecycle
        run = {
            "start": lifecycle.start,
            "positions": lifecycle.observe_position,
            "pause": lifecycle.pause,
            "resume": lifecycle.resume,
            "check-again": lifecycle.check_again,
            "select-route": lifecycle.select_route,
            "refresh": self.app.refresh.execute,
        }[self.command]
        return Response(run(trip_id, body).to_dict())
