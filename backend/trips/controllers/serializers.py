"""Input validation at the edge (FR-001 to FR-004): validate, then build request DTOs."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from django.utils import timezone
from rest_framework import serializers

from trips.dtos.requests import (
    PlaceRequest,
    PlanTripRequest,
    PositionRequest,
    TripCommandRequest,
)

# A form submitted "now" reaches the server a moment later; allow a small grace period.
PAST_DEPARTURE_GRACE = timedelta(minutes=5)
MAX_LOAD_LB = 80_000


class PlaceSerializer(serializers.Serializer[Any]):
    # DRF removes declared fields from the class at runtime; the stubs see a clash with Field.label.
    label = serializers.CharField(max_length=255)  # type: ignore[assignment]
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)


class PlanTripSerializer(serializers.Serializer[Any]):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_at = serializers.DateTimeField()
    load_lb = serializers.IntegerField(
        min_value=1,
        max_value=MAX_LOAD_LB,
        error_messages={
            "min_value": "The load must be at least 1 lb.",
            "max_value": f"The load cannot be more than {MAX_LOAD_LB:,} lb.",
        },
    )
    clock_mode = serializers.ChoiceField(choices=["live", "simulated"], default="live")

    def validate_departure_at(self, value: Any) -> Any:
        if value < timezone.now() - PAST_DEPARTURE_GRACE:
            raise serializers.ValidationError("The departure time is in the past.")
        return value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        origin, destination = attrs["origin"], attrs["destination"]
        if (origin["lat"], origin["lon"]) == (destination["lat"], destination["lon"]):
            raise serializers.ValidationError(
                {"destination": ["The destination is the same place as the origin."]}
            )
        return attrs

    def to_request(self) -> PlanTripRequest:
        data = self.validated_data
        return PlanTripRequest(
            origin=PlaceRequest(**data["origin"]),
            destination=PlaceRequest(**data["destination"]),
            departure_at=data["departure_at"],
            load_lb=data["load_lb"],
            clock_mode=data["clock_mode"],
        )


class GeocodeQuerySerializer(serializers.Serializer[Any]):
    q = serializers.CharField(max_length=200, allow_blank=True, trim_whitespace=True)


class PositionSerializer(serializers.Serializer[Any]):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)


class TripCommandSerializer(serializers.Serializer[Any]):
    """Body of the lifecycle commands (contracts/api.md). The context's `needs` names the
    optional fields this endpoint requires: `position` and/or `route_id`."""

    observed_at = serializers.DateTimeField()
    position = PositionSerializer(required=False)
    route_id = serializers.CharField(required=False, max_length=64)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        missing = {
            name: ["This field is required."]
            for name in self.context.get("needs", ())
            if name not in attrs
        }
        if missing:
            raise serializers.ValidationError(missing)
        return attrs

    def to_request(self) -> TripCommandRequest:
        data = self.validated_data
        position = data.get("position")
        return TripCommandRequest(
            observed_at=data["observed_at"],
            position=PositionRequest(**position) if position else None,
            route_id=data.get("route_id"),
        )
